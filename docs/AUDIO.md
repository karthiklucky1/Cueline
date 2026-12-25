# Audio

Eagle records two sides: your microphone, and what the computer plays (the other people in the call).
The recording is Rust code in `native-module/`. `electron/audio/` uses it.

## Rust module

JavaScript sees one class, `Recorder(kind, device)`, with `start(listener)` and `stop()`, and `listDevices(kind)`.
The listener gets 16-bit mono sound with its rate, a note when the speaker paused, or a problem in plain words.

| File | Job |
| --- | --- |
| `source/microphone.rs` | Microphone, through `cpal` |
| `source/mac_tap.rs` | Mac sound through a Core Audio tap (macOS 14.2 and later) |
| `source/mac_screen.rs` | Mac sound through ScreenCaptureKit, when a tap isn't possible or is switched off in Settings |
| `source/windows.rs` | Windows sound through WASAPI loopback |
| `recording.rs` | One recording: opens the source, fills in silence, notices device changes |
| `gate.rs` | Decides what is speech. Silence is sent as a short piece of zeros every 100 ms |

- The device chosen in Settings is used for the microphone too. If it is missing, the default is used.
- When headphones are plugged in or out, the recording starts again by itself with the new device.
- `stop()` never waits, so the app doesn't freeze while a device closes.

Unit tests: `cargo test` in `native-module` (on Linux it needs the ALSA headers).

## In the app

`electron/audio/MeetingSound.ts` connects each side to its own speech service. Without headphones your microphone
also hears the other side. So a finished line of yours waits until they are done, for up to 5 seconds, and is
dropped when it only repeats their words. `tests/sound.test.ts` covers this.

## Not tested yet

The unit tests cover the decisions, and GitHub builds the module for Mac and Windows. Only a real computer can
show that sound arrives: test a call with speakers, with wired and with Bluetooth headphones, on both systems.
