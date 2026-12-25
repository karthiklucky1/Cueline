// Spaces out requests to an AI service so its per-minute limit isn't hit.

const MINUTE = 60_000;

export class Pace {
    private recent: number[] = [];
    private line: Promise<void> = Promise.resolve();
    private wake: (() => void) | null = null;
    private closed = false;

    constructor(private readonly perMinute: number) {}

    /** Resolves when the next request may go out. First come, first served. */
    acquire(): Promise<void> {
        this.line = this.line.then(async () => {
            for (;;) {
                const now = Date.now();
                this.recent = this.recent.filter(time => now - time < MINUTE);
                if (this.closed || this.recent.length < this.perMinute) break;
                await this.sleep(this.recent[0] + MINUTE - now);
            }
            this.recent.push(Date.now());
        });
        return this.line;
    }

    /** Lets everyone who waits go. */
    destroy(): void {
        this.closed = true;
        this.wake?.();
    }

    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => {
            const timer = setTimeout(resolve, ms);
            this.wake = () => { clearTimeout(timer); resolve(); };
        });
    }
}

/** Requests per minute. Groq's free plan is the only tight one. */
export function paces() {
    return { groq: new Pace(6), gemini: new Pace(120), openai: new Pace(120), claude: new Pace(120) };
}
