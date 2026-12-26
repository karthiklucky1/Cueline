// Runs the answers of the running meeting: gathers what the AI needs, streams the text to the
// meeting window and remembers it. The newest request wins: it stops the one before it, because
// nobody reads two answers at once. See docs/ANSWERS.md.

import type { AnswerNews, Question } from '../api';
import { describeAiError } from '../answers/aiErrors';
import { conversationText } from '../answers/conversation';
import { questionGuide } from '../answers/questionGuide';
import { AnswerWriter, requireText, type AnswerAI, type Background, NO_MATERIAL } from '../answers/writer';
import { earlierInMeeting, meetingSoFar } from '../memory/meetingSearch';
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

type Lane = 'heard' | 'seen';

export interface LiveQuestion {
    question?: string;
    pictures?: string[];
    /** Says what to do with the question or the picture. Made from the question when left out. */
    guide?: string;
    short?: boolean;
    /**
     * For something that may not be a question. Nothing shows until the AI has something to say, an answer that is
     * being written is finished first, and `begin` runs just before the first words. What was heard and what was
     * seen each have a lane: a newer one replaces only the older one in the same lane.
     */
    quiet?: { lane?: Lane; begin(): void };
}

const LIVE_MS = 180_000;
const LIVE_TURNS = 24;
const TYPED_MS = 100_000;
const CHANGE_MS = 60_000;
const OVERVIEW_MS = 120_000;
const DOUBLE_PRESS_MS = 3000;
const REMIND_TURNS = 300;
const RECENT_ANSWERS = 3;
const RECENT_CHARS = 2000;
/** What the AI says instead of an answer when nothing was asked. */
export const NOTHING = 'NOTHING';
const ON_PICTURE = 'SCREEN CONTEXT: The user took the attached picture just now. Answer the question or solve the problem on it. If it shows neither, answer the latest question in the conversation with its help.';

export class Answers {
    private readonly writer: AnswerWriter;
    private readonly now: () => number;
    /** Goes up with every request, so an older one sees that it is not wanted any more. */
    private turn = 0;
    /** The same for quiet requests, which a spoken question doesn't replace. */
    private readonly quietTurn: Record<Lane, number> = { heard: 0, seen: 0 };
    /** Answers that are being written now. */
    private readonly writing = new Set<Promise<unknown>>();
    private lastAsked = { what: '', at: 0 };

    constructor(private readonly talk: () => Talk, private readonly parts: AnswerParts) {
        this.writer = new AnswerWriter(parts.ai, parts.background);
        this.now = parts.now ?? Date.now;
    }

    /** Stops the answer that is being written, because another one comes. */
    replace(): void { this.turn++; }

    /** Stops everything. */
    cancel(): void { this.turn++; this.quietTurn.heard++; this.quietTurn.seen++; }

    /** What to say now. Gives back the answer, or null when there is none. */
    async live({ question, pictures = [], guide, short, quiet }: LiveQuestion): Promise<string | null> {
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
        const use = { type: 'assist', question: asked ?? 'From a screenshot' } as const;
        const start = () => this.writer.live({
            before: meetingSoFar(talk.before(now - LIVE_MS), asked ?? ''),
            conversation: conversationText(talk.since(now - LIVE_MS), LIVE_TURNS),
            meetingType: type,
            question: asked,
            guide: guide ?? (onlyPicture ? ON_PICTURE : questionGuide(asked!, type)),
            imagePaths: pictures.length ? pictures : undefined,
            earlierAnswers: talk.allAnswers, // so a story isn't told twice
            short,
        });
        return quiet ? this.runQuietly(start, use, quiet.begin, quiet.lane ?? 'seen') : this.run('answer', start, use);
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

    /** What the person's documents say that hasn't come up in the whole meeting so far. */
    async remind(): Promise<void> {
        const said = conversationText(this.talk().since(0), REMIND_TURNS);
        const now = `Now it is ${new Date(this.now()).toDateString()}.`;
        await this.run('remind', () => this.writer.fromMaterial('remind', `${now}\n\nSAID SO FAR:\n${said || 'Nothing yet.'}`), { type: 'followup', question: 'Remind me' });
    }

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

    /** Holds the words back until it is clear that they are an answer and no other answer is being written. */
    private async runQuietly(start: () => AsyncIterable<string>, use: Omit<MeetingUse, 'timestamp' | 'answer'>, begin: () => void, lane: Lane): Promise<string | null> {
        const turn = ++this.quietTurn[lane];
        const pieces = start()[Symbol.asyncIterator]();
        let text = '';
        let problem: unknown;
        try {
            while (couldBeNothing(text)) {
                const { done, value } = await pieces.next();
                if (turn !== this.quietTurn[lane]) return null;
                if (done) break;
                text += value;
            }
        } catch (error) {
            problem = error;
        }
        while (this.writing.size && turn === this.quietTurn[lane]) await Promise.all(this.writing);
        if (turn !== this.quietTurn[lane] || (!problem && saysNothing(text))) return null;
        begin();
        return this.run('answer', async function* () {
            if (problem) throw problem;
            if (text) yield text;
            yield* { [Symbol.asyncIterator]: () => pieces };
        }, use);
    }

    private run(kind: string, start: () => AsyncIterable<string>, use: Omit<MeetingUse, 'timestamp' | 'answer'>): Promise<string | null> {
        const answer = this.write(kind, start, use);
        this.writing.add(answer);
        void answer.finally(() => this.writing.delete(answer));
        return answer;
    }

    private async write(kind: string, start: () => AsyncIterable<string>, use: Omit<MeetingUse, 'timestamp' | 'answer'>): Promise<string | null> {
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
            const problem = error instanceof Error && error.message === NO_MATERIAL ? NO_MATERIAL : describeAiError(error);
            this.parts.tell({ type: 'problem', text: problem });
            if (kind === 'answer') this.parts.failed?.(problem);
            return null;
        }
        this.parts.tell({ type: 'finished', kind, text });
        talk.answered(text, this.now(), { ...use, answer: text });
        return text;
    }
}

const letters = (text: string) => text.replace(/[^\p{L}]/gu, '').toUpperCase();
const saysNothing = (text: string) => letters(text) === NOTHING;
/** "No" may still become "NOTHING". */
const couldBeNothing = (text: string) => NOTHING.startsWith(letters(text));
