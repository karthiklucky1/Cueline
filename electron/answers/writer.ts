// Sends a task to the AI and streams the text back. Errors are passed on, so the
// screen can say what went wrong. Pure code: the AI and the user's background come in from outside.

import { MeetingType, SHORT_ANSWER_RULE, meetingPrompt } from '../meeting/meetingTypes';
import { LIVE_REMINDER, Task, WORK_REMINDER, taskPrompt } from './prompts';

export interface AnswerAI {
    /** The service keeps the instructions between questions, so whole documents can go in them. */
    readonly readsAhead?: boolean;
    streamChat(message: string, imagePaths?: string[], context?: string, systemPrompt?: string): AsyncGenerator<string, void, unknown>;
}

/** What the user saved about themselves and the topic. Empty text when there is nothing. */
export interface Background {
    profile(): string;
    documents(question: string): string;
    /** Every document in full, or '' when that is too much to send. */
    wholeDocuments(): string;
    /** As much of all documents as fits, for when there is no question to search with. */
    allDocuments(): string;
}

export interface LiveRequest {
    /** From before the conversation below: what the answer must not contradict. */
    before?: string;
    conversation: string;
    meetingType: MeetingType;
    question?: string;
    /** Which question to answer, or what the attached picture shows. */
    guide?: string;
    imagePaths?: string[];
    /** What Eagle suggested before, oldest first. */
    earlierAnswers?: string[];
    /** One or two sentences instead of the usual format. */
    short?: boolean;
}

const REMINDERS: Partial<Record<MeetingType, string>> = { interview: LIVE_REMINDER, work: WORK_REMINDER };
/** Shown to the person as it is. */
export const NO_MATERIAL = 'Type a few words about the meeting, or add a document.';
const EARLIER_ANSWERS = 6;
const EARLIER_LENGTH = 500;
const OPENINGS = 4;
/** For languages written without spaces. */
const OPENING_LENGTH = 40;

/** An empty reply is an error, never an answer. */
export function requireText(text: string): string {
    if (!text.trim()) throw new Error('The AI model sent back an empty answer.');
    return text;
}

/** Read a whole answer. */
export async function collectAnswer(stream: AsyncIterable<string>): Promise<string> {
    let text = '';
    for await (const part of stream) text += part;
    return requireText(text);
}

/** The same for every question in a meeting, so the AI service can read it ahead of time. */
export function liveInstructions(type: MeetingType, background: Background, readsAhead = false): string {
    return joinParts(meetingPrompt(type) ?? taskPrompt('live'), background.profile(), readsAhead ? background.wholeDocuments() : '');
}

export class AnswerWriter {
    constructor(private readonly ai: AnswerAI, private readonly background: Background) {}

    /** What to say now. The parts that change go in the message, with the question last. */
    live(request: LiveRequest): AsyncGenerator<string, void, unknown> {
        // The end of the conversation helps with questions like "and how much is that?"
        const lookup = `${request.question ?? ''} ${request.conversation.slice(-300)}`;
        const readsAhead = !!this.ai.readsAhead;
        const earlier = (request.earlierAnswers ?? []).slice(-EARLIER_ANSWERS).map((a, i) => `${i + 1}. ${shorten(a)}`);
        const message = joinParts(
            readsAhead && this.background.wholeDocuments() ? '' : this.background.documents(lookup),
            request.before ? `EARLIER IN THIS MEETING:\n${request.before}` : '',
            earlier.length ? `EARLIER ANSWERS (what Eagle suggested; the user may have said it differently or not at all):\n${earlier.join('\n')}` : '',
            `CONVERSATION:\n${request.conversation}`,
            request.guide,
            openings(request.earlierAnswers),
            request.short ? SHORT_ANSWER_RULE : REMINDERS[request.meetingType],
        );
        return this.ai.streamChat(message, request.imagePaths, undefined, liveInstructions(request.meetingType, this.background, readsAhead));
    }

    /** Answer a question the user typed. */
    reply(question: string, conversation: string, imagePaths?: string[]): AsyncGenerator<string, void, unknown> {
        return this.ai.streamChat(
            joinParts(this.background.documents(question), conversation && `CONVERSATION:\n${conversation}`, `QUESTION:\n${question}`),
            imagePaths, undefined, joinParts(taskPrompt('question'), this.background.profile()));
    }

    /** Change the answer on screen, for example make it shorter. */
    change(answer: string, request: string, conversation: string): AsyncGenerator<string, void, unknown> {
        return this.run('change', joinParts(conversation && `CONVERSATION:\n${conversation}`, `ANSWER ON SCREEN:\n${answer}`, `REQUEST:\n${request}`));
    }

    /** Recap, questions to ask, or what is happening now. */
    about(task: 'recap' | 'ask' | 'now', conversation: string): AsyncGenerator<string, void, unknown> {
        return this.run(task, `CONVERSATION:\n${conversation}`);
    }

    /** What to say in today's meeting, or what is still missing in the running one. */
    fromMaterial(task: 'brief' | 'remind', about: string): AsyncGenerator<string, void, unknown> {
        const material = joinParts(this.background.profile(), this.background.allDocuments());
        if (!material) throw new Error(NO_MATERIAL);
        return this.run(task, joinParts(material, about));
    }

    private run(task: Task, message: string): AsyncGenerator<string, void, unknown> {
        return this.ai.streamChat(message, undefined, undefined, taskPrompt(task));
    }
}

function joinParts(...parts: (string | undefined)[]): string {
    return parts.filter(Boolean).join('\n\n');
}

/** Told not to repeat itself, an AI still opens each answer the same way. It has to see the words it used. */
function openings(answers: string[] = []): string {
    const used = [...new Set(answers.slice(-OPENINGS).map(a => a.replace(/[*#>`]/g, '').trim().split(/\s+/).slice(0, 3).join(' ').slice(0, OPENING_LENGTH)).filter(Boolean))];
    return used.length ? `Your last answers opened with ${used.map(words => `"${words}"`).join(', ')}. Open this one in another way.` : '';
}

function shorten(answer: string): string {
    const line = answer.replace(/\s+/g, ' ').trim();
    return line.length > EARLIER_LENGTH ? `${line.slice(0, EARLIER_LENGTH - 3)}...` : line;
}
