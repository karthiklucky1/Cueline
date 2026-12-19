// Detects when your microphone is just hearing the other side through your speakers.
// Without headphones, the mic picks up the meeting audio, so the same words were
// transcribed twice and labelled "You", which also stopped auto-answers.

const STOP = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'so', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'is', 'are', 'was', 'were',
    'be', 'it', 'its', 'this', 'that', 'i', 'me', 'my', 'you', 'your', 'we', 'our', 'he', 'she', 'they', 'them',
    'um', 'uh', 'oh', 'ok', 'okay', 'yeah', 'yes', 'no', 'do', 'does', 'did', 'have', 'has', 'had', 'just', 'like',
]);

export function contentWords(text: string): string[] {
    return text.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/)
        .map(w => w.replace(/'s$/, ''))
        .filter(w => w.length > 1 && !STOP.has(w));
}

interface Heard { words: Set<string>; at: number }

export class EchoFilter {
    private finals: Heard[] = [];
    private interim: Heard | null = null;

    constructor(
        private readonly windowMs = 20000,
        private readonly now: () => number = Date.now,
    ) { }

    /** Words from the other side's audio (system audio channel). */
    noteOtherSide(text: string, final: boolean): void {
        const words = contentWords(text);
        if (!words.length) return;
        const heard = { words: new Set(words), at: this.now() };
        if (final) {
            this.finals.push(heard);
            this.interim = null;
            const cutoff = this.now() - this.windowMs;
            this.finals = this.finals.filter(h => h.at >= cutoff);
        } else {
            this.interim = heard;
        }
    }

    reset(): void {
        this.finals = [];
        this.interim = null;
    }

    /** True when a mic transcript is mostly words the other side just said. */
    isEcho(micText: string): boolean {
        const words = contentWords(micText);
        if (!words.length) return false;
        const now = this.now();
        const recent = [...this.finals, ...(this.interim ? [this.interim] : [])].filter(h => now - h.at <= this.windowMs);
        if (!recent.length) return false;
        const pool = new Set<string>();
        recent.forEach(h => h.words.forEach(w => pool.add(w)));
        const hits = words.filter(w => pool.has(w)).length;
        if (words.length < 3) {
            // Short bits ("number one") only count as echo if the other side spoke just now
            const lastAt = Math.max(...recent.map(h => h.at));
            return hits === words.length && now - lastAt <= 5000;
        }
        return hits / words.length >= 0.6;
    }
}
