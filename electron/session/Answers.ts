// Runs the answers of the running meeting: gathers what the AI needs, streams the text to the
// meeting window and remembers it. The newest request wins: it stops the one before it, because
// nobody reads two answers at once. See docs/ANSWERS.md.

import type { AnswerNews, Question } from '../api';
import { describeAiError } from '../answers/aiErrors';
import { conversationText } from '../answers/conversation';
import { questionGuide } from '../answers/questionGuide';
import { AnswerWriter, requireText, type AnswerAI, type Background } from '../answers/writer';
import { earlierInMeeting } from '../memory/meetingSearch';
import type { MeetingType } from '../meeting/meetingTypes';
import type { MeetingUse } from '../storage/MeetingStore';
import { spokenRequest } from './spokenRequest';
import type { Talk } from './Talk';

export interface AnswerParts {
    ai: AnswerAI;
    background: Background;
    meetingType(): MeetingType;
    tell(news: AnswerNews): void;
    /** An answer to a question from the meeting didn't work out. */
    failed?(problem: string): void;
    now?(): number;
}

export interface LiveQuestion {
    question?: string;
    pictures?: string[];
    /** Says what to do with the question or the picture. Made from the question when left out. */
    guide?: string;
    short?: boolean;
}

const LIVE_MS = 180_000;
const TYPED_MS = 100_000;
const CHANGE_MS = 60_000;
const OVERVIEW_MS = 120_000;
const DOUBLE_PRESS_MS = 3000;
const RECENT_ANSWERS = 3;
const RECENT_CHARS = 2000;
const ON_PICTURE = 'SCREEN CONTEXT: The user took the attached picture just now. Answer the question or solve the problem on it. If it shows neither, answer the latest question in the conversation with its help.';

export class Answers {
    private readonly writer: AnswerWriter;
    private readonly now: () => number;
    /** Goes up with every request, so an older one sees that it is not wanted any more. */
    private turn = 0;
    private lastAsked = { what: '', at: 0 };

    constructor(private readonly talk: () => Talk, private readonly parts: AnswerParts) {
        this.writer = new AnswerWriter(parts.ai, parts.background);
        this.now = parts.now ?? Date.now;
    }

    /** Stops the answer that is being written. */
    cancel(): void { this.turn++; }

    /** What to say now. Gives back the answer, or null when there is none. */
    async live({ question, pictures = [], guide, short }: LiveQuestion): Promise<string | null> {
        const now = this.now();
        const what = JSON.stringify([question, pictures, short]);
        if (what === this.lastAsked.what && now - this.lastAsked.at < DOUBLE_PRESS_MS) return null;
        this.lastAsked = { what, at: now };

        const talk = this.talk();
        const asked = question ?? talk.lastFromThem() ?? undefined;
        if (!asked && !pictures.length) {
            this.parts.tell({ type: 'problem', text: 'Nothing has been heard from the other side yet, so there is no question to answer.' });
            return null;
        }
        const type = this.parts.meetingType();
        const onlyPicture = pictures.length > 0 && !question;
        return this.run('answer', () => this.writer.live({
            conversation: conversationText(talk.since(now - LIVE_MS)),
            meetingType: type,
            question: asked,
            guide: guide ?? (onlyPicture ? ON_PICTURE : questionGuide(asked!, type)),
            imagePaths: pictures.length ? pictures : undefined,
            earlierAnswers: talk.allAnswers, // so a story isn't told twice
            short,
        }), { type: 'assist', question: asked ?? 'From a screenshot' });
    }

    /** Shorter, longer, simpler, or whatever `how` asks for. */
    async change(how: string): Promise<void> {
        const answer = this.talk().lastAnswer;
        if (!answer) {
            this.parts.tell({ type: 'problem', text: 'There is no answer to change yet.' });
            return;
        }
        await this.run(how === 'shorten' ? 'shorten' : 'change', () => this.writer.change(answer, how, this.conversation(CHANGE_MS)), { type: 'followup', question: how });
    }

    async recap(): Promise<void> { await this.about('recap', 'recap', { type: 'followup', question: 'Recap' }); }
    async questions(): Promise<void> { await this.about('ask', 'questions', { type: 'followup_questions', question: 'What can I ask?' }); }

    /** A question the person typed or said to Eagle. */
    async ask({ text, pictures, instructions }: Question): Promise<void> {
        const now = this.now();
        const talk = this.talk();
        const conversation = conversationText(talk.since(now - TYPED_MS));
        const use = { type: 'chat', question: text } as const;
        if (instructions) {
            const message = `${conversation ? `CONVERSATION:\n${conversation}\n\n` : ''}QUESTION:\n${text}`;
            await this.run('chat', () => this.parts.ai.streamChat(message, pictures, undefined, instructions), use);
            return;
        }
        // So that "make it simpler" or "why?" makes sense
        const recent = talk.uses.slice(-RECENT_ANSWERS).map(u => `Question: ${u.question}\nEagle: ${String(u.answer).slice(0, RECENT_CHARS)}`);
        const soFar = [
            earlierInMeeting(talk.before(now - TYPED_MS), text),
            conversation,
            recent.length && `WHAT EAGLE ANSWERED LAST:\n${recent.join('\n')}`,
        ].filter(Boolean).join('\n\n');
        await this.run('chat', () => this.writer.reply(text, soFar, pictures), use);
    }

    /** The person's own words, once the speech service is sure of them. */
    heardMe(text: string): void {
        const request = this.talk().lastAnswer && spokenRequest(text);
        if (request) void this.change(request);
    }

    private about(task: 'recap' | 'ask', kind: string, use: Omit<MeetingUse, 'timestamp' | 'answer'>): Promise<unknown> {
        const conversation = this.conversation(OVERVIEW_MS);
        if (!conversation) {
            this.parts.tell({ type: 'problem', text: 'Nothing was said in the last two minutes.' });
            return Promise.resolve();
        }
        return this.run(kind, () => this.writer.about(task, conversation), use);
    }

    private conversation(ms: number): string {
        return conversationText(this.talk().since(this.now() - ms, true));
    }

    private async run(kind: string, start: () => AsyncIterable<string>, use: Omit<MeetingUse, 'timestamp' | 'answer'>): Promise<string | null> {
        const turn = ++this.turn;
        const wanted = () => turn === this.turn;
        const talk = this.talk();
        let text = '';
        try {
            for await (const piece of start()) {
                if (!wanted()) return null;
                text += piece;
                this.parts.tell({ type: 'piece', kind, text: piece });
            }
            if (!wanted()) return null;
            requireText(text);
        } catch (error) {
            if (!wanted()) return null;
            console.error(`[Answers] No ${kind}:`, error);
            const problem = describeAiError(error);
            this.parts.tell({ type: 'problem', text: problem });
            if (kind === 'answer') this.parts.failed?.(problem);
            return null;
        }
        this.parts.tell({ type: 'finished', kind, text });
        talk.answered(text, this.now(), { ...use, answer: text });
        return text;
    }
}
