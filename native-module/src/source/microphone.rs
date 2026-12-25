//! The microphone, through cpal.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};

use super::{mix, Devices, Sink, Source};

struct Microphone {
    _stream: cpal::Stream,
    rate: u32,
    gone: Arc<AtomicBool>,
}

impl Source for Microphone {
    fn rate(&self) -> u32 {
        self.rate
    }
    fn is_gone(&self) -> bool {
        self.gone.load(Ordering::Relaxed)
    }
}

/// cpal has no ids, so the name is the id.
pub fn devices() -> Result<Devices, String> {
    let found = cpal::default_host().input_devices().map_err(|e| e.to_string())?;
    Ok(found.filter_map(|d| d.name().ok()).map(|name| (name.clone(), name)).collect())
}

pub fn open(device: Option<&str>, sink: Sink) -> Result<Box<dyn Source>, String> {
    let host = cpal::default_host();
    let device = match device {
        Some(name) => host.input_devices().ok().and_then(|mut all| all.find(|d| d.name().is_ok_and(|n| n == name))),
        None => host.default_input_device(),
    }
    .ok_or("No microphone was found.")?;
    let config = device.default_input_config().map_err(|e| format!("The microphone can't be used: {e}"))?;
    let format = config.sample_format();
    let config = config.config();

    let gone = Arc::new(AtomicBool::new(false));
    let stream = match format {
        SampleFormat::F32 => stream::<f32>(&device, &config, sink, gone.clone()),
        SampleFormat::I16 => stream::<i16>(&device, &config, sink, gone.clone()),
        SampleFormat::I32 => stream::<i32>(&device, &config, sink, gone.clone()),
        SampleFormat::U16 => stream::<u16>(&device, &config, sink, gone.clone()),
        SampleFormat::U8 => stream::<u8>(&device, &config, sink, gone.clone()),
        other => return Err(format!("The microphone sends sound in a format Eagle doesn't know ({other}).")),
    }
    .map_err(|e| format!("The microphone can't be opened: {e}"))?;
    stream.play().map_err(|e| format!("The microphone doesn't start: {e}"))?;
    Ok(Box::new(Microphone { _stream: stream, rate: config.sample_rate.0, gone }))
}

fn stream<S>(device: &cpal::Device, config: &cpal::StreamConfig, mut sink: Sink, gone: Arc<AtomicBool>) -> Result<cpal::Stream, cpal::BuildStreamError>
where
    S: SizedSample,
    f32: FromSample<S>,
{
    let channels = config.channels as usize;
    device.build_input_stream(
        config,
        move |data: &[S], _: &cpal::InputCallbackInfo| mix(data.iter().map(|&s| f32::from_sample_(s)), channels, &mut sink),
        move |why| {
            eprintln!("[audio] Microphone: {why}");
            gone.store(true, Ordering::Relaxed);
        },
        None,
    )
}
