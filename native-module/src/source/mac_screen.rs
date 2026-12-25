//! What the Mac plays, through ScreenCaptureKit (macOS 13 and later). Used when a tap isn't possible.
//! It records a whole display, so the picture is made tiny and slow and is never looked at.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::Duration;

use cidre::sc::{self, stream::OutputType, StreamOutput};
use cidre::{arc, cm, define_obj_type, dispatch, ns, objc};
use ringbuf::traits::Producer;

use super::{Sink, Source};

const RATE: u32 = 48_000;
const NO_ACCESS: &str = "Eagle can't hear the other side. Allow it in System Settings > Privacy & Security > Screen & System Audio Recording.";

struct Inner {
    sink: Sink,
}

define_obj_type!(Receiver + sc::stream::OutputImpl, Inner, EAGLE_SCREEN_SOUND);

impl sc::stream::Output for Receiver {}

#[objc::add_methods]
impl sc::stream::OutputImpl for Receiver {
    extern "C" fn impl_stream_did_output_sample_buf(
        &mut self,
        _cmd: Option<&objc::Sel>,
        _stream: &sc::Stream,
        sample: &mut cm::SampleBuf,
        kind: OutputType,
    ) {
        if kind != OutputType::Audio {
            return;
        }
        // One channel was asked for, so there is one buffer
        if let Ok(list) = sample.audio_buf_list::<1>() {
            let buffer = &list.list().buffers[0];
            if !buffer.data.is_null() {
                let samples = unsafe { std::slice::from_raw_parts(buffer.data as *const f32, buffer.data_bytes_size as usize / 4) };
                self.inner_mut().sink.push_slice(samples);
            }
        }
    }
}

struct Screen {
    stream: arc::R<sc::Stream>,
    _receiver: arc::R<Receiver>,
    _queue: arc::R<dispatch::Queue>,
}

impl Source for Screen {
    fn rate(&self) -> u32 {
        RATE
    }
}

impl Drop for Screen {
    fn drop(&mut self) {
        // The receiver has to live until the stream has really stopped
        let (tell, stopped) = mpsc::channel();
        self.stream.stop_with_ch(move |_| {
            let _ = tell.send(());
        });
        let _ = stopped.recv_timeout(Duration::from_secs(1));
    }
}

pub fn open(sink: Sink) -> Result<Box<dyn Source>, String> {
    let filter = whole_screen()?;
    let mut cfg = sc::StreamCfg::new();
    cfg.set_captures_audio(true);
    cfg.set_excludes_current_process_audio(true);
    cfg.set_sample_rate(RATE as i64);
    cfg.set_channel_count(1);
    cfg.set_width(2);
    cfg.set_height(2);
    cfg.set_minimum_frame_interval(cm::Time::new(1, 1));

    let stream = sc::Stream::new(&filter, &cfg);
    let receiver = Receiver::with(Inner { sink });
    let queue = dispatch::Queue::serial_with_ar_pool();
    stream.add_stream_output(receiver.as_ref(), OutputType::Audio, Some(&queue)).map_err(|e| format!("{e:?}"))?;

    let (tell, started) = mpsc::channel();
    stream.start_with_ch(move |error| {
        let _ = tell.send(error.map(|e| format!("{e:?}")));
    });
    let screen = Screen { stream, _receiver: receiver, _queue: queue };
    match started.recv_timeout(Duration::from_secs(5)) {
        Ok(Some(error)) => Err(format!("{NO_ACCESS} ({error})")),
        // No answer yet isn't a failure: sound may still come
        Ok(None) | Err(_) => Ok(Box::new(screen)),
    }
}

/// Asking what can be recorded is also what makes macOS show its permission question.
fn whole_screen() -> Result<arc::R<sc::ContentFilter>, String> {
    let (tell, answer) = mpsc::channel();
    let answered = Arc::new(AtomicBool::new(false));
    sc::ShareableContent::current_with_ch(move |content, _error| {
        if !answered.swap(true, Ordering::Relaxed) {
            let _ = tell.send(content.map(|c| c.retained()));
        }
    });
    let content = answer.recv_timeout(Duration::from_secs(5)).ok().flatten().ok_or(NO_ACCESS)?;
    let displays = content.displays();
    if displays.is_empty() {
        return Err("No display was found to record sound from.".into());
    }
    Ok(sc::ContentFilter::with_display_excluding_windows(&displays[0], &ns::Array::new()))
}
