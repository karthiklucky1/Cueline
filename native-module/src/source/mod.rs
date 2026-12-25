//! Where sound comes from. Each source writes mono samples from -1 to 1 into a `Sink`
//! until it is dropped.

mod microphone;
#[cfg(target_os = "macos")]
mod mac_screen;
#[cfg(target_os = "macos")]
mod mac_tap;
#[cfg(any(target_os = "macos", test))]
mod channels;
#[cfg(target_os = "windows")]
mod windows;

use ringbuf::traits::Producer;
use ringbuf::HeapProd;

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Microphone,
    /// What the computer plays, such as the other people in a call
    Computer,
}

pub type Sink = HeapProd<f32>;
/// Id and name
pub type Devices = Vec<(String, String)>;

pub trait Source {
    /// Samples per second. Can change while recording.
    fn rate(&self) -> u32;
    /// The device was unplugged or stopped working.
    fn is_gone(&self) -> bool {
        false
    }
}

pub fn open(kind: Kind, device: Option<&str>, sink: Sink) -> Result<Box<dyn Source>, String> {
    match kind {
        Kind::Microphone => microphone::open(device, sink),
        Kind::Computer => open_computer(device, sink),
    }
}

pub fn devices(kind: Kind) -> Result<Devices, String> {
    match kind {
        Kind::Microphone => microphone::devices(),
        Kind::Computer => computer_devices(),
    }
}

#[cfg(target_os = "macos")]
fn open_computer(device: Option<&str>, sink: Sink) -> Result<Box<dyn Source>, String> {
    // The tap needs macOS 14.2 and a permission of its own. Screen recording works from macOS 13.
    if device != Some("sck") {
        match mac_tap::Tap::open(device) {
            Ok(tap) => return tap.start(sink),
            Err(why) => eprintln!("[audio] No sound tap, using screen recording: {why}"),
        }
    }
    mac_screen::open(sink)
}
#[cfg(target_os = "macos")]
use mac_tap::devices as computer_devices;

#[cfg(target_os = "windows")]
use windows::{devices as computer_devices, open as open_computer};

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn open_computer(_: Option<&str>, _: Sink) -> Result<Box<dyn Source>, String> {
    Err("Eagle can record the computer's sound only on macOS and Windows.".into())
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn computer_devices() -> Result<Devices, String> {
    Ok(Vec::new())
}

/// Mixes interleaved channels into one. When the sink is full, new sound is dropped.
fn mix(samples: impl ExactSizeIterator<Item = f32>, channels: usize, sink: &mut Sink) {
    let mut samples = samples;
    for _ in 0..samples.len() / channels.max(1) {
        let sum: f32 = samples.by_ref().take(channels).sum();
        let _ = sink.try_push(sum / channels as f32);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ringbuf::traits::{Consumer, Split};
    use ringbuf::HeapRb;

    #[test]
    fn channels_are_mixed_into_one() {
        let (mut sink, mut out) = HeapRb::new(8).split();
        mix([1.0, 0.0, 0.5, 0.5, -1.0, 1.0].into_iter(), 2, &mut sink);
        mix([0.25].into_iter(), 1, &mut sink);
        assert_eq!(out.pop_iter().collect::<Vec<f32>>(), [0.5, 0.5, 0.0, 0.25]);
    }
}
