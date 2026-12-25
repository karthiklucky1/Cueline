import { LLMHelper } from "../LLMHelper";
import { UNIVERSAL_WHAT_TO_ANSWER_PROMPT } from "./prompts";
import { TemporalContext } from "./TemporalContextBuilder";
import { IntentResult } from "./IntentClassifier";
import { MeetingType, SHORT_ANSWER_RULE, meetingPrompt } from "../meeting/meetingTypes";

export interface AnswerOptions {
    meetingType?: MeetingType;
    /** One or two sentences instead of the usual format. */
    short?: boolean;
    /** What was asked, to find the right parts of the user's documents. */
    question?: string;
}

function getDocumentContext(question: string): string {
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { DocumentStore } = require('../documents/DocumentStore');
        return DocumentStore.getInstance().getContext(question);
    } catch (e) {
        console.error('[WhatToAnswerLLM] Could not read documents:', e);
        return '';
    }
}

function getProfileContext(): string {
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { ProfileStore } = require('../profile/ProfileStore');
        return ProfileStore.getInstance().getPromptContext();
    } catch {
        return '';
    }
}

export class WhatToAnswerLLM {
    private llmHelper: LLMHelper;

    constructor(llmHelper: LLMHelper) {
        this.llmHelper = llmHelper;
    }

    // Deprecated non-streaming method (redirect to streaming or implement if needed)
    async generate(cleanedTranscript: string): Promise<string> {
        // Simple wrapper around stream
        const stream = this.generateStream(cleanedTranscript);
        let full = "";
        for await (const chunk of stream) full += chunk;
        return full;
    }

    async *generateStream(
        cleanedTranscript: string,
        temporalContext?: TemporalContext,
        intentResult?: IntentResult,
        imagePaths?: string[],
        screenHint?: string,
        options: AnswerOptions = {}
    ): AsyncGenerator<string> {
        try {
            // Build a rich message context
            // Note: We can't easily inject the complex temporal/intent logic into universal prompt *variables* 
            // but we can prepend it to the message.

            // Eagle: the parts that stay the same between answers (instructions, resume, job
            // description) go in the system prompt, so the AI provider can cache them and start
            // answering sooner. The parts that change go in the message, newest last.
            const profileContext = getProfileContext();
            const instructions = meetingPrompt(options.meetingType ?? 'interview') ?? UNIVERSAL_WHAT_TO_ANSWER_PROMPT;
            const systemPrompt = profileContext ? `${instructions}\n\n${profileContext}` : instructions;

            const contextParts: string[] = [];

            // The last part of the conversation helps with questions like "and how much is that?"
            const documents = getDocumentContext(`${options.question ?? ''} ${cleanedTranscript.slice(-300)}`);
            if (documents) contextParts.push(documents);

            if (temporalContext && temporalContext.hasRecentResponses) {
                // What the candidate was told to say recently, so answers stay consistent and don't repeat
                const recent = temporalContext.previousResponses.slice(-3).map((r, i) => {
                    const t = r.replace(/\s+/g, ' ').trim();
                    return `${i + 1}. "${t.length > 300 ? t.slice(0, 297) + '...' : t}"`;
                }).join('\n');
                contextParts.push(`EARLIER ANSWERS (stay consistent, don't repeat them word for word):\n${recent}`);
            }

            // The question-type guidance from auto-answer replaces the generic intent guess
            if (intentResult && !screenHint) {
                contextParts.push(`<intent_and_shape>
DETECTED INTENT: ${intentResult.intent}
ANSWER SHAPE: ${intentResult.answerShape}
</intent_and_shape>`);
            }

            contextParts.push(`CONVERSATION:\n${cleanedTranscript}`);

            if (screenHint) {
                contextParts.push(screenHint);
            }

            if (options.short) {
                contextParts.push(SHORT_ANSWER_RULE);
            }

            const fullMessage = contextParts.join('\n\n');

            yield* this.llmHelper.streamChat(fullMessage, imagePaths, undefined, systemPrompt);

        } catch (error) {
            // Eagle: pass the real error on so the overlay can say what went wrong
            console.error("[WhatToAnswerLLM] Stream failed:", error);
            throw error;
        }
    }
}
