//! Decides which sound is worth sending to the speech service.
//!
//! Speech goes out at once. Silence is replaced by a short piece of zeros now and then, which keeps
//! the service's clock and connection going with a fifth of the data. Time is counted in frames,
//! not read from a clock, so the same sound always gives the same result.

use std::collections::VecDeque;
use webrtc_vad::{SampleRate, Vad, VadMode};

pub const FRAME_MS: u32 = 20;
const VAD_RATE: usize = 16_000;
const VAD_FRAME: usize = VAD_RATE * FRAME_MS as usize / 1000;
/// One frame of zeros is sent for every this many silent frames
const HEARTBEAT: u32 = 5;
/// Speech has to be this many times louder than the background
const ABOVE_NOISE: f32 = 3.0;

pub struct Settings {
    /// Anything quieter than this is never speech (loudness from 0 to 32767)
    pub quietest: f32,
    /// How long sound still goes out after the last speech
    pub hold_ms: u32,
    /// How much sound from before the speech goes out with it, so that no first word is cut
    pub lead_ms: u32,
    /// Accept more sounds as speech
    pub lenient: bool,
}

impl Settings {
    /// A person close to a microphone, in a room with typing and fans. The hold spans the short
    /// pauses inside a sentence: the speech service mishears words that come in cut-up pieces.
    pub const MICROPHONE: Settings = Settings { quietest: 20.0, hold_ms: 700, lead_ms: 300, lenient: false };
    /// Call sound is clean but can be quiet and heavily compressed. Short pauses stay in the stream.
    pub const COMPUTER: Settings = Settings { quietest: 10.0, hold_ms: 800, lead_ms: 300, lenient: true };
}

#[derive(Debug, PartialEq)]
pub enum Verdict {
    Send(Vec<i16>),
    Drop,
}

pub struct Gate {
    settings: Settings,
    vad: Vad,
    rate: u32,
    background: f32,
    /// Silent frames since the last speech
    silent: u32,
    open: bool,
    recent: VecDeque<Vec<i16>>,
}

impl Gate {
    pub fn new(rate: u32, settings: Settings) -> Self {
        let mode = if settings.lenient { VadMode::Quality } else { VadMode::Aggressive };
        Self {
            vad: Vad::new_with_rate_and_mode(SampleRate::Rate16kHz, mode),
            rate,
            background: settings.quietest,
            silent: 0,
            // Open at first, so the very first word of a meeting is sent whatever it sounds like
            open: true,
            recent: VecDeque::new(),
            settings,
        }
    }

    pub fn frame_len(&self) -> usize {
        (self.rate * FRAME_MS / 1000) as usize
    }

    /// Takes one frame. The second value is true on the one frame where the speaker has stopped.
    pub fn judge(&mut self, frame: Vec<i16>) -> (Verdict, bool) {
        let loudness = loudness(&frame);
        if loudness > (self.background * ABOVE_NOISE).max(self.settings.quietest) && self.is_voice(&frame) {
            self.silent = 0;
            self.open = true;
            let mut out: Vec<i16> = self.recent.drain(..).flatten().collect();
            out.extend(frame);
            return (Verdict::Send(out), false);
        }

        self.silent += 1;
        if self.open && self.silent * FRAME_MS <= self.settings.hold_ms {
            return (Verdict::Send(frame), false);
        }
        let just_stopped = std::mem::replace(&mut self.open, false);

        // Follow the background down fast and up slowly, so a cough doesn't make Eagle deaf
        let speed = if loudness < self.background { 0.2 } else { 0.02 };
        self.background += (loudness - self.background) * speed;

        let zeros = Verdict::Send(vec![0; frame.len()]);
        self.recent.push_back(frame);
        if self.recent.len() as u32 * FRAME_MS > self.settings.lead_ms {
            self.recent.pop_front();
        }
        (if self.silent % HEARTBEAT == 0 { zeros } else { Verdict::Drop }, just_stopped)
    }

    fn is_voice(&mut self, frame: &[i16]) -> bool {
        // If the detector can't judge, loudness alone decides
        self.vad.is_voice_segment(&squeeze(frame, VAD_FRAME)).unwrap_or(true)
    }
}

fn loudness(frame: &[i16]) -> f32 {
    let sum: f64 = frame.iter().map(|&s| (s as f64).powi(2)).sum();
    (sum / frame.len().max(1) as f64).sqrt() as f32
}

/// Fits a frame into `len` samples by averaging neighbours. Good enough for the voice detector.
fn squeeze(frame: &[i16], len: usize) -> Vec<i16> {
    (0..len)
        .map(|i| {
            let from = i * frame.len() / len;
            let to = ((i + 1) * frame.len() / len).max(from + 1).min(frame.len());
            let part = &frame[from.min(to - 1)..to];
            (part.iter().map(|&s| s as i32).sum::<i32>() / part.len() as i32) as i16
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gate(hold_ms: u32, lead_ms: u32) -> Gate {
        Gate::new(48_000, Settings { quietest: 20.0, hold_ms, lead_ms, lenient: true })
    }

    /// A buzz with overtones at the pitch of a voice, which the detector takes for speech
    fn voice(at: usize) -> Vec<i16> {
        (0..960)
            .map(|i| {
                let t = (at * 960 + i) as f32 / 48_000.0;
                (1..12).map(|n| (t * 140.0 * n as f32 * std::f32::consts::TAU).sin() * 4000.0 / n as f32).sum::<f32>() as i16
            })
            .collect()
    }

    fn hush() -> Vec<i16> {
        (0..960).map(|i| (i % 5) as i16).collect()
    }

    /// Speaks for a while, then is quiet for `frames`
    fn quiet_after_speech(g: &mut Gate, frames: usize) -> Vec<(Verdict, bool)> {
        for i in 0..20 {
            g.judge(voice(i));
        }
        (0..frames).map(|_| g.judge(hush())).collect()
    }

    #[test]
    fn speech_goes_out_unchanged() {
        let mut g = gate(100, 100);
        for i in 0..20 {
            assert_eq!(g.judge(voice(i)), (Verdict::Send(voice(i)), false));
        }
    }

    #[test]
    fn a_stop_is_told_once_after_the_hold() {
        let mut g = gate(100, 100);
        let after = quiet_after_speech(&mut g, 50);
        assert_eq!(after.iter().filter(|r| r.1).count(), 1);
        assert!((5..12).contains(&after.iter().position(|r| r.1).unwrap()), "right after the 100 ms hold");
    }

    #[test]
    fn silence_is_a_fifth_of_the_frames_and_all_zeros() {
        let mut g = gate(0, 100);
        let after = quiet_after_speech(&mut g, 200);
        let sent: Vec<_> = after[100..].iter().filter(|r| r.0 != Verdict::Drop).collect();
        assert_eq!(sent.len(), 20);
        assert!(sent.iter().all(|r| r.0 == Verdict::Send(vec![0; 960])));
    }

    #[test]
    fn the_sound_before_speech_goes_out_with_it() {
        let mut g = gate(0, 100);
        quiet_after_speech(&mut g, 100);
        let first = (0..10).find_map(|i| match g.judge(voice(i)).0 {
            Verdict::Send(s) if s.iter().any(|&x| x != 0) => Some(s),
            _ => None,
        });
        assert_eq!(first.unwrap().len(), 960 * 6, "five frames from before, and the frame itself");
    }

    #[test]
    fn steady_noise_is_not_speech() {
        let mut g = gate(0, 0);
        let mut seed = 1u32;
        let mut noise = || {
            (0..960)
                .map(|_| {
                    seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    ((seed >> 16) as i16) / 100
                })
                .collect::<Vec<i16>>()
        };
        for _ in 0..500 {
            g.judge(noise());
        }
        let sent = (0..100).filter(|_| matches!(g.judge(noise()).0, Verdict::Send(s) if s.iter().any(|&x| x != 0))).count();
        assert!(sent < 10, "{sent} of 100 noise frames were sent");
    }

    #[test]
    fn any_rate_fits_the_voice_detector() {
        for rate in [8_000usize, 16_000, 44_100, 48_000, 96_000] {
            let frame = vec![1000i16; rate / 50];
            assert_eq!(squeeze(&frame, VAD_FRAME), vec![1000; VAD_FRAME]);
        }
    }
}
