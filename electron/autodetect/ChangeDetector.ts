// Notices when a meeting window gets new content, such as a chat message.
// Works on tiny grayscale pictures, so it costs almost nothing and sends nothing anywhere; only a
// settled change triggers a real screenshot. Video and animations never settle, so each small block
// of the picture is judged by itself: the ones that keep moving are left out.

export type ChangeState = 'stable' | 'changing' | 'new-content';

/** Which settled changes wait: none, only those where things keep moving (video), or all. */
export type Hold = 'none' | 'restless' | 'all';

export interface ChangeDetectorOptions {
    /** How long it must stay still after changing before it counts. */
    settleMs?: number;
}

/** Brightness difference (0-255) that is more than noise from resizing. */
const VISIBLE = 6;
/**
 * Pixels that have to change. In a full-screen window, about 8 screen points per pixel, "Thanks!" in a Teams bubble
 * changes about 55; in a smaller window more. An average over the whole window would miss short messages.
 */
const ENOUGH = 40;
/** Pixels on each side of a block. */
const BLOCK = 8;
/** A block that moved more often than this lately has to be still for longer, one second for each time. */
const CALM = 3;
const MOST_RESTLESS = 30;
/** How many samples it takes to forget one movement. */
const FORGET = 20;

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
    private movedAt = new Float64Array(0);
    private moves = new Float64Array(0);
    private readonly settleMs: number;

    constructor(options: ChangeDetectorOptions = {}) {
        this.settleMs = options.settleMs ?? 800;
    }

    reset(): void {
        this.baseline = null;
        this.previous = null;
    }

    /** Treat the current picture as already seen (e.g. right after answering it). */
    acceptCurrent(): void {
        if (this.previous) this.baseline = this.previous.slice();
    }

    /** A change that is held back counts as soon as nobody holds it back any more. */
    feed(sample: Uint8Array, now: number, width = sample.length, hold: Hold = 'none'): ChangeState {
        const { baseline, previous } = this;
        this.previous = sample;
        const columns = Math.ceil(width / BLOCK);
        const blockOf = (i: number) => Math.floor(Math.floor(i / width) / BLOCK) * columns + Math.floor((i % width) / BLOCK);
        if (!baseline || !previous || baseline.length !== sample.length) {
            this.baseline = sample.slice();
            const blocks = columns * Math.ceil(sample.length / width / BLOCK);
            this.movedAt = new Float64Array(blocks).fill(-Infinity);
            this.moves = new Float64Array(blocks);
            return 'stable';
        }

        const moved = new Uint16Array(this.moves.length);
        const isNew = new Uint16Array(this.moves.length);
        for (let i = 0; i < sample.length; i++) {
            if (Math.abs(sample[i] - previous[i]) > VISIBLE) moved[blockOf(i)]++;
            if (Math.abs(sample[i] - baseline[i]) > VISIBLE) isNew[blockOf(i)]++;
        }

        let moving = 0, settled = 0, waiting = 0;
        for (let b = 0; b < moved.length; b++) {
            this.moves[b] = Math.max(0, this.moves[b] - 1 / FORGET);
            if (moved[b] > 1) {
                this.movedAt[b] = now;
                this.moves[b] = Math.min(MOST_RESTLESS, this.moves[b] + 1);
            }
            const calm = this.moves[b] <= CALM;
            if (calm) moving += moved[b];
            const still = this.settleMs + (calm ? 0 : (this.moves[b] - CALM) * 1000);
            if (now - this.movedAt[b] >= still) settled += calm || hold === 'none' ? isNew[b] : 0;
            else if (calm) waiting += isNew[b];
        }
        if (moving >= ENOUGH) return 'changing';
        if (settled < ENOUGH) return 'stable';
        if (waiting >= ENOUGH || hold === 'all') return 'changing';

        this.acceptCurrent();
        return 'new-content';
    }
}
