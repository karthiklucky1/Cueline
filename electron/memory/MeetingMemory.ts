// Answers questions about past meetings. The meetings and the AI come in from outside.

import { AnswerAI, collectAnswer } from '../answers/writer';
import { taskPrompt } from '../answers/prompts';
import { MeetingIndex, PastMeeting, aboutOneMeeting } from './meetingSearch';

export interface MeetingSource {
    get(id: string): PastMeeting | null;
    /** All meetings, newest first, and a key that changes when any of them does. */
    all(): { key: string; load(): PastMeeting[] };
}

export class MeetingMemory {
    private cached: { key: string; index: MeetingIndex } | null = null;

    constructor(private readonly source: MeetingSource, private readonly ai: AnswerAI) {}

    /** Null when this meeting has nothing to answer from. */
    async askMeeting(id: string, question: string): Promise<AsyncGenerator<string, void, unknown> | null> {
        const meeting = this.source.get(id);
        if (!meeting) return null;
        let found = aboutOneMeeting(meeting, question);
        if (found && !found.complete) found = aboutOneMeeting(meeting, `${question} ${await this.otherWords(question)}`);
        return found && this.answer(found.text, question);
    }

    /** Null when there are no meetings yet. */
    async askAll(question: string): Promise<AsyncGenerator<string, void, unknown> | null> {
        const { key, load } = this.source.all();
        if (this.cached?.key !== key) this.cached = { key, index: new MeetingIndex(load()) };
        const { index } = this.cached;
        const list = index.list();
        if (!list) return null;
        const parts = index.search(question) || index.search(await this.otherWords(question));
        return this.answer(`MEETINGS, NEWEST FIRST:\n${list}${parts ? `\n\nPARTS OF WHAT WAS SAID:\n${parts}` : ''}`, question);
    }

    private answer(material: string, question: string): AsyncGenerator<string, void, unknown> {
        const today = new Date().toISOString().slice(0, 10);
        return this.ai.streamChat(`${material}\n\nTODAY: ${today}\n\nQUESTION:\n${question}`, undefined, undefined, taskPrompt('memory'));
    }

    /** Word search misses "price" when they said "cost", or a question in another language. */
    private async otherWords(question: string): Promise<string> {
        try {
            return await collectAnswer(this.ai.streamChat(`QUESTION:\n${question}`, undefined, undefined, taskPrompt('words')));
        } catch (e) {
            console.warn('[Memory] No other search words:', e instanceof Error ? e.message : e);
            return '';
        }
    }
}
