//! What the Mac plays, through a Core Audio process tap (macOS 14.2 and later).
//!
//! A tap can't be read directly. It has to be part of a private "aggregate" device, together
//! with the output device whose clock it follows. That device then delivers the sound.

use std::time::Instant;

use cidre::core_audio::{self as ca, aggregate_device_keys as key, sub_device_keys};
use cidre::{arc, cat, cf, ns, os};

use super::channels::ChannelCount;
use super::{mix, Devices, Sink, Source};

pub fn devices() -> Result<Devices, String> {
    let all = ca::System::devices().map_err(|e| format!("{e:?}"))?;
    let plays = |d: &ca::Device| d.output_stream_cfg().is_ok_and(|c| c.number_buffers() > 0);
    Ok(all
        .iter()
        .filter(|d| plays(d))
        .filter_map(|d| Some((d.uid().ok()?.to_string(), d.name().ok()?.to_string())))
        .collect())
}

/// A tap that exists but doesn't record yet. If this works, permission and macOS version are fine.
pub struct Tap {
    tap: ca::TapGuard,
    device: ca::AggregateDevice,
    rate: f64,
    clock: Clock,
}

/// The output device that a recording follows.
struct Clock {
    id: String,
    /// The person chose it. Otherwise it is whatever the Mac plays through.
    chosen: bool,
}

struct Listener {
    sink: Sink,
    channels: ChannelCount,
    rate: f64,
    start: Instant,
}

struct Running {
    // Dropped in this order: stop the device, then remove the tap, then free what the callback used
    device: ca::hardware::StartedDevice<ca::AggregateDevice>,
    _tap: ca::TapGuard,
    _listener: Box<Listener>,
    rate: f64,
    clock: Clock,
}

impl Source for Running {
    fn rate(&self) -> u32 {
        self.device.nominal_sample_rate().unwrap_or(self.rate) as u32
    }
    fn is_gone(&self) -> bool {
        let is_clock = |d: &ca::Device| d.uid().is_ok_and(|u| u.to_string() == self.clock.id);
        if self.clock.chosen {
            ca::System::devices().is_ok_and(|all| !all.iter().any(is_clock))
        } else {
            // Headphones were plugged in or out: start again with the new device
            ca::System::default_output_device().is_ok_and(|d| !is_clock(&d))
        }
    }
}

impl Tap {
    pub fn open(device: Option<&str>) -> Result<Tap, String> {
        Self::create(device).map_err(|e| format!("{e:?}"))
    }

    fn create(wanted: Option<&str>) -> os::Result<Tap> {
        let output = match wanted {
            Some(id) => ca::System::devices()?.into_iter().find(|d| d.uid().is_ok_and(|u| u.to_string() == id)),
            None => None,
        };
        let chosen = output.is_some();
        let output = match output {
            Some(found) => found,
            None => ca::System::default_output_device()?,
        };
        let clock = output.uid()?;
        // "Excluding" nobody: the sound of every app
        let tap = ca::TapDesc::with_mono_global_tap_excluding_processes(&ns::Array::new()).create_process_tap()?;
        let device = ca::AggregateDevice::with_desc(&describe(&clock, &*tap.uid()?))?;
        let rate = tap.asbd()?.sample_rate;
        Ok(Tap { tap, device, rate, clock: Clock { id: clock.to_string(), chosen } })
    }

    pub fn start(self, sink: Sink) -> Result<Box<dyn Source>, String> {
        let mut listener = Box::new(Listener { sink, channels: ChannelCount::new(), rate: self.rate, start: Instant::now() });
        let callback = self.device.create_io_proc_id(on_sound, Some(&mut *listener)).map_err(|e| format!("{e:?}"))?;
        let device = ca::device_start(self.device, Some(callback)).map_err(|e| format!("{e:?}"))?;
        Ok(Box::new(Running { device, _tap: self.tap, _listener: listener, rate: self.rate, clock: self.clock }))
    }
}

/// The description of the aggregate device, in the form Core Audio asks for.
fn describe(clock: &cf::String, tap: &cf::String) -> arc::R<cf::DictionaryOf<cf::String, cf::Type>> {
    let entry = |id: &cf::String| cf::DictionaryOf::with_keys_values(&[sub_device_keys::uid()], &[id.as_type_ref()]);
    let (clock_entry, tap_entry) = (entry(clock), entry(tap));
    let outputs = cf::ArrayOf::from_slice(&[clock_entry.as_ref()]);
    let taps = cf::ArrayOf::from_slice(&[tap_entry.as_ref()]);
    let id = cf::Uuid::new().to_cf_string();
    let name = cf::String::from_str("Eagle");
    let (yes, no) = (cf::Boolean::value_true(), cf::Boolean::value_false());

    let (keys, values): (Vec<&cf::String>, Vec<&cf::Type>) = [
        (key::uid(), id.as_type_ref()),
        (key::name(), name.as_type_ref()),
        (key::main_sub_device(), clock.as_type_ref()),
        (key::sub_device_list(), outputs.as_type_ref()),
        (key::tap_list(), taps.as_type_ref()),
        (key::tap_auto_start(), yes.as_type_ref()),
        (key::is_private(), yes.as_type_ref()), // other apps don't see it
        (key::is_stacked(), no.as_type_ref()),
    ]
    .into_iter()
    .unzip();
    let keys: [&cf::String; 8] = keys.try_into().unwrap_or_else(|_| unreachable!());
    let values: [&cf::Type; 8] = values.try_into().unwrap_or_else(|_| unreachable!());
    cf::DictionaryOf::with_keys_values(&keys, &values)
}

/// Core Audio calls this on its own real-time thread, so it only copies samples.
extern "C" fn on_sound(
    _device: ca::Device,
    _now: &cat::AudioTimeStamp,
    input: &cat::AudioBufList<1>,
    _input_time: &cat::AudioTimeStamp,
    _output: &mut cat::AudioBufList<1>,
    _output_time: &cat::AudioTimeStamp,
    listener: Option<&mut Listener>,
) -> os::Status {
    let buffer = &input.buffers[0];
    if let Some(l) = listener.filter(|_| !buffer.data.is_null()) {
        // Taps always deliver 32-bit floats
        let samples = unsafe { std::slice::from_raw_parts(buffer.data as *const f32, buffer.data_bytes_size as usize / 4) };
        let now = l.start.elapsed().as_secs_f64();
        let channels = l.channels.count(samples.len(), buffer.number_channels as usize, l.rate, now);
        mix(samples.iter().copied(), channels, &mut l.sink);
    }
    os::Status::NO_ERR
}
