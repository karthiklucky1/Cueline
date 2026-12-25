//! Records the microphone or the computer's own sound for Eagle.
//! Everything here ends in one JavaScript class, `Recorder`. See docs/AUDIO.md.

mod gate;
mod recording;
mod source;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;

use recording::{record, News};
use source::Kind;

#[napi(object)]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
}

/// One message to JavaScript. Exactly one of `sound`, `paused` and `problem` is set.
#[napi(object)]
pub struct Message {
    /// 16-bit mono samples, little endian
    pub sound: Option<Buffer>,
    /// Samples per second of `sound`
    pub rate: Option<u32>,
    /// The speaker stopped talking
    pub paused: Option<bool>,
    pub problem: Option<String>,
}

fn message(news: News) -> Message {
    let mut m = Message { sound: None, rate: None, paused: None, problem: None };
    match news {
        News::Sound { samples, rate } => {
            m.sound = Some(samples.iter().flat_map(|s| s.to_le_bytes()).collect::<Vec<u8>>().into());
            m.rate = Some(rate);
        }
        News::Paused => m.paused = Some(true),
        News::Problem(text) => m.problem = Some(text),
    }
    m
}

fn kind_of(name: &str) -> Result<Kind> {
    match name {
        "microphone" => Ok(Kind::Microphone),
        "computer" => Ok(Kind::Computer),
        other => Err(Error::from_reason(format!("Unknown kind of sound: {other}"))),
    }
}

/// `kind` is "microphone" or "computer".
#[napi]
pub fn list_devices(kind: String) -> Result<Vec<AudioDevice>> {
    let found = source::devices(kind_of(&kind)?).map_err(Error::from_reason)?;
    Ok(found.into_iter().map(|(id, name)| AudioDevice { id, name }).collect())
}

#[napi]
pub struct Recorder {
    kind: Kind,
    device: Option<String>,
    /// Set while recording. Setting it to true ends that recording's thread.
    stop: Option<Arc<AtomicBool>>,
}

#[napi]
impl Recorder {
    #[napi(constructor)]
    pub fn new(kind: String, device: Option<String>) -> Result<Self> {
        let device = device.filter(|d| !d.is_empty() && d != "default");
        Ok(Self { kind: kind_of(&kind)?, device, stop: None })
    }

    /// Returns at once. Opening the device can take seconds, so it happens on the recording's thread.
    #[napi(ts_args_type = "listener: (message: Message) => void")]
    pub fn start(&mut self, listener: JsFunction) -> Result<()> {
        if self.stop.is_some() {
            return Ok(());
        }
        let tell: ThreadsafeFunction<Message, ErrorStrategy::Fatal> =
            listener.create_threadsafe_function(0, |call| Ok(vec![call.value]))?;
        let stop = Arc::new(AtomicBool::new(false));
        self.stop = Some(stop.clone());
        let (kind, device) = (self.kind, self.device.clone());
        std::thread::spawn(move || {
            record(kind, device, &stop, |news| {
                tell.call(message(news), ThreadsafeFunctionCallMode::NonBlocking);
            })
        });
        Ok(())
    }

    /// Doesn't wait for the device to close, so the app never freezes here.
    #[napi]
    pub fn stop(&mut self) {
        if let Some(stop) = self.stop.take() {
            stop.store(true, Ordering::Relaxed);
        }
    }
}

impl Drop for Recorder {
    fn drop(&mut self) {
        self.stop();
    }
}
