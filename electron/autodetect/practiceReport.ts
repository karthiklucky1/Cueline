// Records what happened to each practice question, so a practice run ends with a
// report you can read (or paste to someone helping you) instead of guessing.

import { classifyQuestion } from './questionDetector';
import { contentWords } from './echoFilter';

export interface PracticeQuestionRecord {
    index: number;
    text: string;
    expect: string;
    startAt: number;
    speechEndAt?: number;
    firstHeardAt?: number;
    heard: string[];
    lastInterim?: string;
    answered?: { at: number; qtype?: string; ok?: boolean; error?: string };
    skippedAt?: number;
    echoDropped: number;
    /** Mic lines shown as "You" that were the practice voice (echo that got through). */
    micLines: string[];
    /** Mic lines shown as "You" that were you talking (e.g. reading the answer aloud). */
    spokenLines: number;
    soundSamples: number;
    quietSamples: number;
    soundFirstAt?: number;
    soundLastAt?: number;
}

export interface PracticeSummary {
    total: number;
    heard: number;
    rightType: number;
    answered: number;
    echoLeaks: number;
    speed?: 'normal' | 'double' | 'off';
}

export class PracticeRecorder {
    readonly questions: PracticeQuestionRecord[] = [];
    private speaking = false;

    constructor(private readonly now: () => number = Date.now) { }

    private get current(): PracticeQuestionRecord | undefined {
        return this.questions[this.questions.length - 1];
    }

    startQuestion(index: number, text: string, expect: string): void {
        this.questions.push({ index, text, expect, startAt: this.now(), heard: [], echoDropped: 0, micLines: [], spokenLines: 0, soundSamples: 0, quietSamples: 0 });
        this.speaking = true;
    }

    speechEnded(): void {
        const q = this.current;
        if (q) q.speechEndAt = this.now();
        this.speaking = false;
    }

    /** Text from the other side (the system audio channel). */
    otherSide(text: string, final: boolean): void {
        const q = this.current;
        if (!q || !text.trim()) return;
        if (q.firstHeardAt === undefined) q.firstHeardAt = this.now();
        if (final) {
            q.heard.push(text.trim());
            q.lastInterim = undefined;
        } else {
            q.lastInterim = text.trim();
        }
    }

    answered(qtype?: string): void {
        const q = this.current;
        if (q && !q.answered) q.answered = { at: this.now(), qtype };
    }

    /** The AI call for the current question finished: ok = an answer came back. */
    answerResult(ok: boolean): void {
        const q = [...this.questions].reverse().find(x => x.answered && x.answered.ok === undefined);
        if (q?.answered) q.answered.ok = ok;
    }

    /** The reason the AI call failed, as shown in the overlay. */
    aiError(message: string): void {
        const q = [...this.questions].reverse().find(x => x.answered);
        if (q?.answered && !q.answered.error) q.answered.error = message;
    }

    skipped(): void {
        const q = this.current;
        if (q && q.skippedAt === undefined) q.skippedAt = this.now();
    }

    echoDropped(): void {
        const q = this.current;
        if (q) q.echoDropped++;
    }

    /**
     * A mic line that was shown as "You". If it's mostly the question's own words, it's the
     * practice voice coming back through the mic (echo); otherwise it's you talking.
     */
    micLine(text: string): void {
        const q = this.current;
        if (!q || !text.trim()) return;
        const words = contentWords(text);
        const asked = new Set(contentWords(q.text));
        const hits = words.filter(w => asked.has(w)).length;
        const isEcho = words.length > 0 && (words.length < 3 ? hits === words.length : hits / words.length >= 0.6);
        if (isEcho) q.micLines.push(text.trim());
        else q.spokenLines++;
    }

    /**
     * System audio chunk while the question is read, for the speed check. Quiet chunks between
     * two sounds (pauses between sentences) count; quiet chunks after the last sound don't.
     */
    systemAudio(samples: number, hasSound: boolean): void {
        const q = this.current;
        if (!q || !this.speaking) return;
        if (!hasSound) {
            if (q.soundFirstAt !== undefined) q.quietSamples += samples;
            return;
        }
        const t = this.now();
        if (q.soundFirstAt === undefined) {
            // The first chunk only marks the start; its samples belong to the time before it
            q.soundFirstAt = t;
            return;
        }
        q.soundSamples += q.quietSamples + samples;
        q.quietSamples = 0;
        q.soundLastAt = t;
    }

    /** Samples per second of sound, compared to the rate the speech service was told. 1.0 = right speed. */
    speedRatio(expectedRate: number): number | undefined {
        let samples = 0, ms = 0;
        for (const q of this.questions) {
            if (q.soundFirstAt === undefined || q.soundLastAt === undefined) continue;
            const span = q.soundLastAt - q.soundFirstAt;
            if (span < 800) continue;
            samples += q.soundSamples;
            ms += span;
        }
        if (ms < 1500 || !expectedRate) return undefined;
        return samples / (ms / 1000) / expectedRate;
    }

    private heardText(q: PracticeQuestionRecord): string {
        return [...q.heard, ...(q.lastInterim ? [q.lastInterim] : [])].join(' ');
    }

    private detectedType(q: PracticeQuestionRecord): string | undefined {
        if (q.answered?.qtype) return q.answered.qtype;
        const heard = this.heardText(q);
        return heard ? classifyQuestion(heard) : undefined;
    }

    private typeOk(q: PracticeQuestionRecord): boolean {
        if (q.expect.startsWith('Repeat')) return q.skippedAt !== undefined && !q.answered;
        return this.detectedType(q) === q.expect && !!q.answered && q.answered.ok !== false;
    }

    summary(expectedRate: number): PracticeSummary {
        const ratio = this.speedRatio(expectedRate);
        const speed = ratio === undefined ? undefined
            : ratio > 0.8 && ratio < 1.25 ? 'normal'
                : ratio > 0.4 && ratio < 0.6 ? 'double' : 'off';
        return {
            total: this.questions.length,
            heard: this.questions.filter(q => this.heardText(q)).length,
            rightType: this.questions.filter(q => this.typeOk(q)).length,
            answered: this.questions.filter(q => q.answered && q.answered.ok !== false).length,
            echoLeaks: this.questions.reduce((n, q) => n + q.micLines.length, 0),
            speed,
        };
    }

    report(info: { systemRate: number; sttRate: number; finishedAll: boolean; when?: Date }): string {
        const s = this.summary(info.sttRate);
        const ratio = this.speedRatio(info.sttRate);
        const lines: string[] = [];
        const when = (info.when ?? new Date()).toLocaleString();
        lines.push(`Cueline practice report (${when})${info.finishedAll ? '' : ' (stopped early)'}`);
        const spoken = this.questions.reduce((n, q) => n + q.spokenLines, 0);
        lines.push(`Questions heard: ${s.heard}/${s.total} · handled as expected: ${s.rightType}/${s.total} · answered: ${s.answered} · echo shown as You: ${s.echoLeaks} · your own lines: ${spoken}`);
        const speedText = ratio === undefined ? 'not measured (too little sound)'
            : `${Math.round(ratio * 100)}% of expected (${s.speed === 'normal' ? 'normal' : s.speed === 'double' ? 'DOUBLE SPEED' : 'WRONG SPEED'})`;
        lines.push(`System audio: device ${info.systemRate} Hz, speech service told ${info.sttRate} Hz, sound arriving at ${speedText}`);
        lines.push('');
        for (const q of this.questions) {
            const heard = this.heardText(q);
            const delay = (at?: number) => at === undefined ? '-' : `${((at - q.startAt) / 1000).toFixed(1)}s`;
            const detected = this.detectedType(q) ?? '-';
            const outcome = q.answered
                ? (q.answered.ok === false
                    ? `AI FAILED after ${delay(q.answered.at)}${q.answered.error ? `: ${q.answered.error}` : ''}`
                    : `answered after ${delay(q.answered.at)}`)
                : q.skippedAt !== undefined ? `skipped as repeat after ${delay(q.skippedAt)}` : 'NO ANSWER';
            lines.push(`${q.index}. ${this.typeOk(q) ? 'OK  ' : 'FAIL'} expected ${q.expect}, got ${q.expect.startsWith('Repeat') ? (q.skippedAt !== undefined ? 'Repeat (skipped)' : detected) : detected} · ${outcome}`);
            lines.push(`   said:  ${q.text}`);
            lines.push(`   heard: ${heard ? `${heard} (first words after ${delay(q.firstHeardAt)})` : 'NOTHING on the other-side channel'}`);
            if (q.echoDropped || q.micLines.length || q.spokenLines) {
                const parts = [`${q.echoDropped} echo line(s) removed`];
                if (q.micLines.length) parts.push(`${q.micLines.length} echo line(s) shown as You: ${q.micLines.map(m => `"${m}"`).join(', ')}`);
                if (q.spokenLines) parts.push(`${q.spokenLines} line(s) of you talking`);
                lines.push(`   mic: ${parts.join(', ')}`);
            }
        }
        return lines.join('\n');
    }
}
