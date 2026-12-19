// Notices when a watched screen area (the meeting chat) gets new content.
// Works on tiny grayscale thumbnails, so it costs almost nothing and sends
// nothing anywhere; only a settled change triggers a real screenshot.

export type ChangeState = 'stable' | 'changing' | 'new-content';

export interface ChangeDetectorOptions {
    /** Average per-pixel difference (0-255) that counts as new content. */
    changeThreshold?: number;
    /** Difference between two samples that means it's still moving. */
    motionThreshold?: number;
    /** How long it must stay still after changing before it counts. */
    settleMs?: number;
}

export function meanAbsDiff(a: Uint8Array, b: Uint8Array): number {
    if (a.length !== b.length || a.length === 0) return 255;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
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
    private readonly changeThreshold: number;
    private readonly motionThreshold: number;
    private readonly settleMs: number;

    constructor(options: ChangeDetectorOptions = {}) {
        this.changeThreshold = options.changeThreshold ?? 2.5;
        this.motionThreshold = options.motionThreshold ?? 1.2;
        this.settleMs = options.settleMs ?? 1200;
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

        const moving = meanAbsDiff(sample, this.previous) > this.motionThreshold;
        this.previous = sample;
        if (moving) {
            this.lastMotionAt = now;
            return 'changing';
        }

        if (meanAbsDiff(sample, this.baseline) > this.changeThreshold && now - this.lastMotionAt >= this.settleMs) {
            this.baseline = sample;
            return 'new-content';
        }
        return 'stable';
    }
}
