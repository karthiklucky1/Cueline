// Small helpers for raw sound: 16-bit little-endian samples, one channel.

const TAPS_PER_SIDE = 12;

function gcd(a: number, b: number): number {
    return b === 0 ? a : gcd(b, a % b);
}

/**
 * Changes the sample rate of a stream, chunk by chunk, without clicks at the joins.
 * Each output sample is a weighted sum of its neighbours (a windowed sinc filter), which
 * also removes tones the lower rate can't hold.
 */
export class RateChanger {
    private readonly up: number;
    private readonly down: number;
    private readonly reach: number;
    private readonly weights = new Map<number, Float32Array>();
    private samples: Float32Array;
    /** Position of the next output sample inside `samples`, counted in 1/up steps. */
    private next: number;

    constructor(readonly from: number, readonly to: number) {
        const shared = gcd(from, to);
        this.up = to / shared;
        this.down = from / shared;
        this.reach = Math.ceil(TAPS_PER_SIDE * Math.max(1, from / to));
        this.samples = new Float32Array(this.reach);
        this.next = this.reach * this.up;
    }

    push(pcm: Buffer): Buffer {
        if (this.from === this.to) return pcm;
        const count = pcm.length >> 1;
        const all = new Float32Array(this.samples.length + count);
        all.set(this.samples);
        for (let i = 0; i < count; i++) all[this.samples.length + i] = pcm.readInt16LE(i * 2);

        const out: number[] = [];
        for (;;) {
            const centre = Math.floor(this.next / this.up);
            if (centre + this.reach >= all.length) break;
            const weights = this.weightsFor(this.next % this.up);
            let sum = 0;
            for (let k = 0; k < weights.length; k++) sum += weights[k] * all[centre - this.reach + 1 + k];
            out.push(Math.max(-32768, Math.min(32767, Math.round(sum))));
            this.next += this.down;
        }

        const drop = Math.min(all.length, Math.max(0, Math.floor(this.next / this.up) - this.reach));
        this.samples = all.slice(drop);
        this.next -= drop * this.up;

        const result = Buffer.alloc(out.length * 2);
        out.forEach((value, i) => result.writeInt16LE(value, i * 2));
        return result;
    }

    private weightsFor(phase: number): Float32Array {
        const known = this.weights.get(phase);
        if (known) return known;
        const cutoff = Math.min(1, this.to / this.from) * 0.92;
        const weights = new Float32Array(this.reach * 2);
        let total = 0;
        for (let k = 0; k < weights.length; k++) {
            const distance = k - this.reach + 1 - phase / this.up;
            const x = Math.PI * distance * cutoff;
            const sinc = x === 0 ? 1 : Math.sin(x) / x;
            const window = Math.abs(distance) >= this.reach ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * distance) / this.reach);
            weights[k] = sinc * window;
            total += weights[k];
        }
        for (let k = 0; k < weights.length; k++) weights[k] /= total;
        this.weights.set(phase, weights);
        return weights;
    }
}

/** The capture module sends all-zero chunks while nobody speaks. */
export function isBlank(pcm: Buffer): boolean {
    return pcm.every(byte => byte === 0);
}

/** Loudness of the loudest 20 ms, so one short word in a long quiet clip still counts. */
export function loudest(pcm: Buffer, rate: number): number {
    const step = Math.max(1, Math.floor(rate / 50));
    const count = pcm.length >> 1;
    let best = 0;
    for (let start = 0; start < count; start += step) {
        const end = Math.min(count, start + step);
        let sum = 0;
        for (let i = start; i < end; i++) sum += pcm.readInt16LE(i * 2) ** 2;
        best = Math.max(best, Math.sqrt(sum / (end - start)));
    }
    return best;
}

export function seconds(pcm: Buffer, rate: number): number {
    return pcm.length / 2 / rate;
}

/** Puts a WAV header in front of raw sound. */
export function toWav(pcm: Buffer, rate: number): Buffer {
    const head = Buffer.alloc(44);
    head.write('RIFF', 0, 'ascii');
    head.writeUInt32LE(pcm.length + 36, 4);
    head.write('WAVEfmt ', 8, 'ascii');
    head.writeUInt32LE(16, 16); // size of the format block
    head.writeUInt16LE(1, 20); // plain PCM
    head.writeUInt16LE(1, 22); // one channel
    head.writeUInt32LE(rate, 24);
    head.writeUInt32LE(rate * 2, 28);
    head.writeUInt16LE(2, 32);
    head.writeUInt16LE(16, 34);
    head.write('data', 36, 'ascii');
    head.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([head, pcm]);
}
