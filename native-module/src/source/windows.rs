//! What Windows plays, through WASAPI "loopback": an output device opened as if it were a microphone.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::thread::JoinHandle;
use std::time::Duration;

use ringbuf::traits::Producer;
use wasapi::{get_default_device, initialize_mta, AudioCaptureClient, AudioClient, Device, DeviceCollection, Direction, Handle, SampleType, ShareMode, WaveFormat};

use super::{Devices, Sink, Source};

type Failure = Box<dyn std::error::Error>;

/// Mono 32-bit floats. Windows converts to this for us.
const BYTES: usize = 4;
/// While nothing plays, Windows says nothing. This is how often to look whether to stop.
const WAIT_MS: u32 = 100;

pub fn devices() -> Result<Devices, String> {
    // Has no effect when the thread is already set up, as Electron's main thread is
    let _ = initialize_mta();
    all_outputs()
        .map(|all| all.iter().filter_map(|d| Some((d.get_id().ok()?, d.get_friendlyname().ok()?))).collect())
        .map_err(|e| e.to_string())
}

fn all_outputs() -> Result<Vec<Device>, Failure> {
    let list = DeviceCollection::new(&Direction::Render)?;
    Ok((0..list.get_nbr_devices()?).filter_map(|i| list.get_device_at_index(i).ok()).collect())
}

struct Loopback {
    rate: u32,
    stop: Arc<AtomicBool>,
    gone: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Source for Loopback {
    fn rate(&self) -> u32 {
        self.rate
    }
    fn is_gone(&self) -> bool {
        self.gone.load(Ordering::Relaxed)
    }
}

impl Drop for Loopback {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

/// WASAPI objects must stay on the thread that made them, so that thread opens and reads.
pub fn open(device: Option<&str>, mut sink: Sink) -> Result<Box<dyn Source>, String> {
    let device = device.map(str::to_owned);
    let (stop, gone) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
    let (stop_here, gone_here) = (stop.clone(), gone.clone());
    let (tell, opened) = mpsc::channel();

    let thread = std::thread::spawn(move || {
        let _ = initialize_mta();
        let stream = match Stream::open(device.as_deref()) {
            Ok((stream, rate)) => {
                let _ = tell.send(Ok(rate));
                stream
            }
            Err(why) => {
                let _ = tell.send(Err(format!("Windows can't record its own sound: {why}")));
                return;
            }
        };
        while !stop_here.load(Ordering::Relaxed) {
            let gone = match stream.read(&mut sink) {
                Ok(heard) => !heard && stream.is_old_default(),
                Err(why) => {
                    eprintln!("[audio] Loopback ended: {why}");
                    true
                }
            };
            if gone {
                gone_here.store(true, Ordering::Relaxed);
                break;
            }
        }
        let _ = stream.client.stop_stream();
    });

    let rate = opened
        .recv_timeout(Duration::from_secs(10))
        .unwrap_or_else(|_| Err("Windows didn't open the sound device in time.".into()))?;
    Ok(Box::new(Loopback { rate, stop, gone, thread: Some(thread) }))
}

struct Stream {
    client: AudioClient,
    reader: AudioCaptureClient,
    ready: Handle,
    /// Set when this is the default device, not one the person chose
    default_id: Option<String>,
}

impl Stream {
    fn open(wanted: Option<&str>) -> Result<(Stream, u32), Failure> {
        let chosen = match wanted {
            Some(id) => all_outputs()?.into_iter().find(|d| d.get_id().is_ok_and(|i| i == id)),
            None => None,
        };
        let (device, default_id) = match chosen {
            Some(device) => (device, None),
            None => {
                let device = get_default_device(&Direction::Render)?;
                let id = device.get_id()?;
                (device, Some(id))
            }
        };
        let mut client = device.get_iaudioclient()?;
        let rate = client.get_mixformat()?.get_samplespersec();
        let format = WaveFormat::new(32, 32, &SampleType::Float, rate as usize, 1, None);
        let (period, _) = client.get_periods()?;
        // An output device with the direction Capture is what makes it a loopback
        client.initialize_client(&format, period, &Direction::Capture, &ShareMode::Shared, true)?;
        let ready = client.set_get_eventhandle()?;
        let reader = client.get_audiocaptureclient()?;
        client.start_stream()?;
        Ok((Stream { client, reader, ready, default_id }, rate))
    }

    /// Windows now plays through another device, such as headphones that were plugged in.
    fn is_old_default(&self) -> bool {
        let now = get_default_device(&Direction::Render).and_then(|d| d.get_id()).ok();
        self.default_id.is_some() && now.is_some() && now != self.default_id
    }

    /// Waits a moment for sound and passes on all there is. False if there was none.
    fn read(&self, sink: &mut Sink) -> Result<bool, Failure> {
        let _ = self.ready.wait_for_event(WAIT_MS); // running out of time only means silence
        let mut bytes = VecDeque::new();
        while self.reader.get_next_nbr_frames()?.unwrap_or(0) > 0 {
            self.reader.read_from_device_to_deque(BYTES, &mut bytes)?;
        }
        let bytes = bytes.make_contiguous();
        sink.push_iter(bytes.chunks_exact(BYTES).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])));
        Ok(!bytes.is_empty())
    }
}
