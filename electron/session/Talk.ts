// What was said and answered in the running meeting. Pure code, unit tested.

import type { Speaker, Turn } from '../answers/conversation';
import { isLikelyQuestion } from '../autodetect/questionDetector';
import type { MeetingUse, TranscriptLine } from '../storage/MeetingStore';

type Side = 'interviewer' | 'user';
const SPEAKER: Record<Side, Speaker> = { interviewer: 'them', user: 'me' };

/** Unfinished words that repeat the line just finished come this soon after it. */
const SAME_WORDS_MS = 1000;
const MOST_USES = 500;

export class Talk {
    /** Everything said, for the saved meeting. */
    readonly lines: TranscriptLine[] = [];
    readonly uses: MeetingUse[] = [];
    private answers: { text: string; at: number }[] = [];
    /** What they are saying right now, before the speech service is sure of it. */
    private unfinished: { text: string; at: number } | null = null;
    /** "Start over" hides what came before from the AI. The saved meeting keeps it. */
    private from = 0;

    constructor(readonly startedAt: number) {}

    hear(speaker: Side, text: string, final: boolean, at: number): void {
        const said = text.trim();
        if (!said) return;
        if (final) {
            this.lines.push({ speaker, text: said, timestamp: at });
            if (speaker === 'interviewer') this.unfinished = null;
        } else if (speaker === 'interviewer') {
            this.unfinished = { text: said, at };
        }
    }

    answered(text: string, at: number, use: Omit<MeetingUse, 'timestamp'>): void {
        this.answers.push({ text, at });
        this.uses.push({ ...use, timestamp: at });
        if (this.uses.length > MOST_USES) this.uses.shift();
    }

    startOver(now: number): void {
        this.from = now;
        this.answers = [];
        this.unfinished = null;
    }

    get lastAnswer(): string | undefined {
        return this.answers[this.answers.length - 1]?.text;
    }

    /** Everything Eagle suggested since the start, or since "start over". */
    get allAnswers(): string[] {
        return this.answers.map(a => a.text);
    }

    /** What people said since then, with the words that are still coming in. */
    since(at: number, withAnswers = false): Turn[] {
        const start = Math.max(at, this.from);
        const turns: Turn[] = this.lines
            .filter(l => l.timestamp >= start)
            .map(l => ({ speaker: SPEAKER[l.speaker as Side], text: l.text, at: l.timestamp }));
        const current = this.current();
        if (current && current.at >= start) turns.push({ speaker: 'them', ...current });
        if (withAnswers) turns.push(...this.answers.filter(a => a.at >= start).map((a): Turn => ({ speaker: 'eagle', ...a })));
        return turns;
    }

    /** Lines from before that moment, but not from before "start over". */
    before(at: number): TranscriptLine[] {
        return this.lines.filter(l => l.timestamp >= this.from && l.timestamp < at);
    }

    /** What the other side asked last, or else the last thing they said. */
    lastFromThem(): string | null {
        const theirs = this.since(0).filter(t => t.speaker === 'them').map(t => t.text);
        const last = theirs[theirs.length - 1];
        if (!last) return null;
        // "Take your time." after a question is not the question
        return theirs.slice(-3).reverse().find(isLikelyQuestion) ?? last;
    }

    /** Everything said, for saving. Words that never became final are better than no words. */
    transcript(): TranscriptLine[] {
        const current = this.current();
        return current ? [...this.lines, { speaker: 'interviewer', text: current.text, timestamp: current.at }] : [...this.lines];
    }

    private current(): { text: string; at: number } | null {
        const words = this.unfinished;
        if (!words) return null;
        const last = this.lines.filter(l => l.speaker === 'interviewer').pop();
        const repeated = last && words.at - last.timestamp < SAME_WORDS_MS && last.text.toLowerCase().startsWith(words.text.toLowerCase());
        return repeated ? null : words;
    }
}
