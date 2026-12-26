// Decides when Eagle answers on its own during a call.
//
// - Waits for the interviewer to pause after a question, then fires once.
// - If they keep talking after a short pause, it waits again and uses the full text.
// - A new question is answered also while you are talking. Your own words arrive late (they are
//   checked for echo first), so they say nothing about whether you heard the question.
// - In a meeting at work, a requirement ("we need a filter here") fires like a question.
// - "I put it in the chat" / "look at my screen" fire a screen-based answer.
// - A rephrased question that was already answered is skipped.

import { ContentCue, detectContentCue, isLikelyQuestion, isRequirement, isRepeatOf, lastSentences, questionPart, words } from './questionDetector';

export type AutoTriggerKind = 'question' | 'task' | ContentCue;

export interface AutoTrigger {
    kind: AutoTriggerKind;
    /** The interviewer's words that caused the trigger (last sentences of their turn). */
    question: string;
}

export interface AutoSkip {
    question: string;
    previous: string;
}

export interface TranscriptInput {
    speaker: 'interviewer' | 'user';
    text: string;
    final: boolean;
}

export interface AutoAnswerOptions {
    /** Quiet time after the interviewer's last words before answering. */
    pauseMs?: number;
    /** Shorter wait when the last sentence clearly ends with a question mark. */
    quickPauseMs?: number;
    /** How long an answered question counts for repeat detection. */
    repeatWindowMs?: number;
    now?: () => number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (handle: unknown) => void;
    /** Whether "we need an export button here" gets an answer too. In an interview it's them talking about the job. */
    answersTasks?: () => boolean;
}

const MAX_TURN_CHARS = 2000;

export class AutoAnswerController {
    private enabled = true;
    private turnText = '';
    /** They are talking, or have just finished and the pause after it isn't over yet. */
    private theirTurn = false;
    private timer: unknown = null;
    private answered: { question: string; at: number }[] = [];

    private readonly pauseMs: number;
    private readonly quickPauseMs: number;
    private readonly repeatWindowMs: number;
    private readonly now: () => number;
    private readonly answersTasks: () => boolean;
    private readonly setTimer: (fn: () => void, ms: number) => unknown;
    private readonly clearTimer: (handle: unknown) => void;

    constructor(
        private readonly onTrigger: (trigger: AutoTrigger) => void,
        private readonly onSkip: (skip: AutoSkip) => void = () => { },
        options: AutoAnswerOptions = {},
    ) {
        // Deepgram already waits ~400ms of silence before a final; keep our extra wait short
        this.pauseMs = options.pauseMs ?? 800;
        this.quickPauseMs = Math.min(options.quickPauseMs ?? 300, this.pauseMs);
        this.repeatWindowMs = options.repeatWindowMs ?? 10 * 60 * 1000;
        this.answersTasks = options.answersTasks ?? (() => false);
        this.now = options.now ?? Date.now;
        this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
        this.clearTimer = options.clearTimer ?? ((h) => clearTimeout(h as NodeJS.Timeout));
    }

    setEnabled(enabled: boolean): void {
        this.enabled = enabled;
        if (!enabled) this.cancel();
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    /** New meeting: forget everything. */
    reset(): void {
        this.cancel();
        this.theirTurn = false;
        this.turnText = '';
        this.answered = [];
    }

    onTranscript(segment: TranscriptInput): void {
        if (!this.enabled) return;
        const text = segment.text.trim();
        if (!text) return;

        if (segment.speaker === 'user') {
            // You reply to something that wasn't a question: what they say next is a new turn. Only confirmed
            // words count; half-recognised mic sound is often the speakers' echo (see EchoFilter).
            if (!this.theirTurn && segment.final && words(text).length >= 2) this.turnText = '';
            return;
        }

        // Interviewer is (still) talking: hold off until they pause again.
        this.cancel();
        this.theirTurn = true;
        if (!segment.final) return;

        this.turnText = `${this.turnText} ${text}`.trim().slice(-MAX_TURN_CHARS);
        // "...how did you handle it?" is clearly finished: answer sooner. If they keep talking,
        // the next words cancel this, and a follow-up question gets its own fresh answer.
        const wait = /\?\s*$/.test(text) && isLikelyQuestion(text) ? this.quickPauseMs : this.pauseMs;
        this.timer = this.setTimer(() => {
            this.timer = null;
            this.theirTurn = false;
            this.evaluate();
        }, wait);
    }

    /** Listening paused: drop the half-heard turn, keep the answered-questions memory. */
    clearPending(): void {
        this.cancel();
        this.theirTurn = false;
        this.turnText = '';
    }

    /** You pressed "What to Answer" yourself: count the current question as answered. */
    markAnsweredNow(): void {
        this.cancel();
        const q = questionPart(this.turnText);
        if (q) this.remember(q);
        this.theirTurn = false;
        this.turnText = '';
    }

    private evaluate(): void {
        if (!this.enabled || !this.turnText) return;

        const tail = lastSentences(this.turnText, 3);
        const cue = detectContentCue(tail);
        if (cue) {
            this.fire({ kind: cue, question: tail });
            return;
        }

        const kind = isLikelyQuestion(this.turnText) ? 'question' : this.answersTasks() && isRequirement(this.turnText) ? 'task' : null;
        if (!kind) return; // still explaining; keep listening

        // A task often takes a few sentences to explain
        const question = lastSentences(this.turnText, kind === 'task' ? 4 : 2);
        const previous = this.findRepeat(questionPart(question));
        if (previous) {
            this.turnText = '';
            this.onSkip({ question, previous });
            return;
        }
        this.fire({ kind, question });
    }

    private fire(trigger: AutoTrigger): void {
        this.remember(questionPart(trigger.question));
        this.turnText = '';
        this.onTrigger(trigger);
    }

    private remember(question: string): void {
        const now = this.now();
        this.answered = this.answered.filter(a => now - a.at < this.repeatWindowMs);
        this.answered.push({ question, at: now });
    }

    private findRepeat(question: string): string | null {
        const now = this.now();
        for (let i = this.answered.length - 1; i >= 0; i--) {
            const a = this.answered[i];
            if (now - a.at >= this.repeatWindowMs) continue;
            if (isRepeatOf(question, a.question)) return a.question;
        }
        return null;
    }

    private cancel(): void {
        if (this.timer !== null) {
            this.clearTimer(this.timer);
            this.timer = null;
        }
    }
}
