//! One recording, from opening the device to stopping. Runs on a thread of its own.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use ringbuf::traits::{Consumer, Split};
use ringbuf::HeapRb;

use crate::gate::{Gate, Settings, Verdict, FRAME_MS};
use crate::source::{open, Kind, Source};

/// Room for a few seconds of sound, in case this thread gets no time for a while
const BUFFER: usize = 1 << 18;
const LOOK_EVERY: Duration = Duration::from_millis(8);
const CHECK_DEVICE_EVERY: Duration = Duration::from_millis(500);
/// Windows sends nothing at all while nothing plays. After this long, silence is filled in.
const NOTHING_FOR: Duration = Duration::from_millis(200);
const TRY_AGAIN_AFTER: Duration = Duration::from_secs(2);

pub enum News {
    Sound { samples: Vec<i16>, rate: u32 },
    Paused,
    Problem(String),
}

/// Records until `stop` is set. If the device goes away, such as unplugged headphones,
/// the recording goes on with the computer's default device.
pub fn record(kind: Kind, device: Option<String>, stop: &AtomicBool, tell: impl Fn(News)) {
    let stopped = || stop.load(Ordering::Relaxed);
    let mut wanted = device;
    let mut complained = false;
    while !stopped() {
        let (sink, mut sound) = HeapRb::<f32>::new(BUFFER).split();
        match open(kind, wanted.as_deref(), sink) {
            Ok(source) => {
                complained = false;
                listen(kind, source.as_ref(), &mut sound, &stopped, &tell);
                if stopped() {
                    return;
                }
                wanted = None;
            }
            Err(_) if wanted.is_some() => wanted = None, // at once with the default device
            Err(why) => {
                if !std::mem::replace(&mut complained, true) && !stopped() {
                    tell(News::Problem(why));
                }
                let until = Instant::now() + TRY_AGAIN_AFTER;
                while !stopped() && Instant::now() < until {
                    std::thread::sleep(LOOK_EVERY);
                }
            }
        }
    }
}

/// Passes sound on until told to stop or until the device is gone.
fn listen(kind: Kind, source: &dyn Source, sound: &mut impl Consumer<Item = f32>, stopped: &impl Fn() -> bool, tell: &impl Fn(News)) {
    let new_gate = |rate| Gate::new(rate, if kind == Kind::Microphone { Settings::MICROPHONE } else { Settings::COMPUTER });
    let mut rate = source.rate();
    let mut gate = new_gate(rate);
    let mut waiting: Vec<i16> = Vec::new();
    let mut last_sound = Instant::now();
    let mut last_check = Instant::now();

    while !stopped() {
        let before = waiting.len();
        waiting.extend(sound.pop_iter().map(|s| (s * 32767.0) as i16)); // `as` also limits the value
        if waiting.len() > before {
            last_sound = Instant::now();
        } else if last_sound.elapsed() > NOTHING_FOR {
            last_sound += Duration::from_millis(FRAME_MS as u64);
            waiting.resize(gate.frame_len().max(before), 0);
        }

        while waiting.len() >= gate.frame_len() {
            let frame = waiting.drain(..gate.frame_len()).collect();
            let (verdict, paused) = gate.judge(frame);
            if let Verdict::Send(samples) = verdict {
                tell(News::Sound { samples, rate });
            }
            if paused {
                tell(News::Paused);
            }
        }

        if last_check.elapsed() > CHECK_DEVICE_EVERY {
            last_check = Instant::now();
            if source.is_gone() {
                return;
            }
            // Bluetooth headphones change their rate when their microphone is switched on
            let now = source.rate();
            if now != rate {
                rate = now;
                gate = new_gate(rate);
                waiting.clear();
            }
        }
        std::thread::sleep(LOOK_EVERY);
    }
}
