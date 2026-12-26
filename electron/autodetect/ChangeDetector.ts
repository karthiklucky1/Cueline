// Notices when a watched screen area (the meeting chat) gets new content.
// Works on tiny grayscale thumbnails, so it costs almost nothing and sends
// nothing anywhere; only a settled change triggers a real screenshot.

export type ChangeState = 'stable' | 'changing' | 'new-content';

export interface ChangeDetectorOptions {
    /** How long it must stay still after changing before it counts. */
    settleMs?: number;
}

/** Brightness difference (0-255) that is more than noise from resizing. */
const VISIBLE = 6;
/**
 * Pixels that have to change. With 8 screen points per pixel, "Thanks!" in a Teams bubble changes about 55 and
 * "Dana is typing…" about 22. An average over the whole area missed short messages in a chat with empty space.
 */
const ENOUGH = 40;

function changedPixels(a: Uint8Array, b: Uint8Array): number {
    let count = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > VISIBLE) count++;
    return count;
}

/** BGRA bitmap (as Electron's NativeImage.toBitmap gives) to grayscale bytes. */
export function bgraToGray(bitmap: Uint8Array | Buffer): Uint8Array {
    const out = new Uint8Array(Math.floor(bitmap.length / 4));
    for (let i = 0, j = 0; j < out.length; i += 4, j++) {
        out[j] = (bitmap[i + 2] * 77 + bitmap[i + 1] * 150 + bitmap[i] * 29) >> 8;
    }
    return out;
}

export class ChangeDetector {
    private baseline: Uint8Array | null = null;
    private previous: Uint8Array | null = null;
    private lastMotionAt = 0;
    private readonly settleMs: number;

    constructor(options: ChangeDetectorOptions = {}) {
        this.settleMs = options.settleMs ?? 800;
    }

    reset(): void {
        this.baseline = null;
        this.previous = null;
        this.lastMotionAt = 0;
    }

    /** Treat the current picture as already seen (e.g. right after answering it). */
    acceptCurrent(): void {
        if (this.previous) this.baseline = this.previous;
    }

    feed(sample: Uint8Array, now: number): ChangeState {
        if (!this.baseline || !this.previous || this.baseline.length !== sample.length) {
            this.baseline = sample;
            this.previous = sample;
            this.lastMotionAt = now;
            return 'stable';
        }

        const moving = changedPixels(sample, this.previous) >= ENOUGH;
        this.previous = sample;
        if (moving) {
            this.lastMotionAt = now;
            return 'changing';
        }

        if (changedPixels(sample, this.baseline) >= ENOUGH && now - this.lastMotionAt >= this.settleMs) {
            this.baseline = sample;
            return 'new-content';
        }
        return 'stable';
    }
}
