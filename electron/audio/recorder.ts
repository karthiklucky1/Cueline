// The door to the Rust audio module. The app also starts without it, only without sound.
import type { Message, Recorder, SoundKind } from 'eagle-audio';

export type { Message, SoundKind };

let audio: typeof import('eagle-audio') | null = null;
let missing = '';
try {
    audio = require('eagle-audio');
} catch (e: any) {
    missing = `The audio module is missing: ${e.message}`;
    console.error('[Audio]', missing);
}

export function listDevices(kind: SoundKind): { id: string; name: string }[] {
    try {
        return audio?.listDevices(kind) ?? [];
    } catch (e) {
        console.error(`[Audio] Could not list devices (${kind}):`, e);
        return [];
    }
}

/** Starts recording and returns the function that stops it. After that, `listener` is never called again. */
export function record(kind: SoundKind, device: string | undefined, listener: (message: Message) => void): () => void {
    let recorder: Recorder | null = null;
    let on = true;
    if (!audio) {
        listener({ problem: missing });
    } else {
        recorder = new audio.Recorder(kind, device);
        recorder.start(message => { if (on) listener(message); });
    }
    return () => { on = false; recorder?.stop(); };
}

/** How loud the loudest sample is, from 0 to 1. */
export function level(sound: Buffer): number {
    let peak = 0;
    for (let at = 0; at + 1 < sound.length; at += 2) peak = Math.max(peak, Math.abs(sound.readInt16LE(at)));
    return peak / 32768;
}
