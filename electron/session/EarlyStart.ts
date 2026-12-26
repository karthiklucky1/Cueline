// Lets the AI read the instructions, resume and job description shortly before they are needed, so
// the first answer doesn't wait for that. See docs/ANSWERS.md.

const MINUTE = 60_000;
/** Claude forgets after five minutes without a request. */
const EVERY_MS = 4 * MINUTE;
const BEFORE_MS = 10 * MINUTE;
/** Interviews start late, and Eagle may be started a bit later. */
const AFTER_MS = 15 * MINUTE;

export interface EarlyStartParts {
    inMeeting(): boolean;
    interviewAt(): string | null | undefined;
    /** False when the picked service has no way to do this. */
    warm(): Promise<boolean>;
    now?(): number;
}

export class EarlyStart {
    constructor(private readonly parts: EarlyStartParts) {}

    watch(): void {
        void this.check();
        setInterval(() => void this.check(), EVERY_MS).unref();
    }

    /** Answers work without this too, so a problem only gets logged. */
    async check(): Promise<void> {
        if (!this.parts.inMeeting() && !isClose(this.parts.interviewAt(), this.parts.now?.() ?? Date.now())) return;
        try {
            if (await this.parts.warm()) console.log('[AI] Claude has read the resume and job description.');
        } catch (error) {
            console.warn('[AI] Could not get ready early:', error instanceof Error ? error.message : error);
        }
    }
}

function isClose(interviewAt: string | null | undefined, now: number): boolean {
    const wait = Date.parse(interviewAt ?? '') - now;
    return wait <= BEFORE_MS && wait >= -AFTER_MS;
}
