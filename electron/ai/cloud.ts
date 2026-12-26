// Talks to OpenAI, Claude, Groq and Gemini through their own libraries.

import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { GROQ_PICTURES, type CloudService } from './models';
import type { AiRequest, Ask, Words } from './request';

const GROQ_ADDRESS = 'https://api.groq.com/openai/v1';
/** A live answer that hasn't started by then is of no use any more. */
const PATIENCE = { timeout: 30_000, maxRetries: 1 };
/** Includes what Claude thinks before it answers. */
const CLAUDE_MOST_TOKENS = 16_000;
/** Shorter instructions are not worth keeping on Claude's side. */
const CACHE_FROM_CHARS = 3000;

export interface CloudClient {
    ask: Ask;
    /** Lets the service read the instructions before the first question, and keep them for a few minutes. */
    warm?(model: string, system: string): Promise<void>;
    /** The library's own client, for web research. */
    raw: any;
}

export function connect(service: CloudService, key: string): CloudClient {
    switch (service) {
        case 'openai': { const raw = new OpenAI({ apiKey: key, ...PATIENCE }); return { raw, ask: r => askChatGpt(raw, r), warm: (model, system) => warmChatGpt(raw, model, system) }; }
        case 'groq': { const raw = new OpenAI({ apiKey: key, baseURL: GROQ_ADDRESS, ...PATIENCE }); return { raw, ask: r => askGroq(raw, r) }; }
        case 'claude': { const raw = new Anthropic({ apiKey: key, ...PATIENCE }); return { raw, ask: r => askClaude(raw, r), warm: (model, system) => warmClaude(raw, model, system) }; }
        case 'gemini': { const raw = new GoogleGenAI({ apiKey: key }); return { raw, ask: r => askGemini(raw, r), warm: (model, system) => warmGemini(raw, model, system) }; }
    }
}

export async function* askOpenAi(client: any, { model, system, message, pictures }: AiRequest, extra: object = {}): Words {
    const content = pictures.length
        ? [{ type: 'text', text: message }, ...pictures.map(p => ({ type: 'image_url', image_url: { url: `data:${p.type};base64,${p.base64}` } }))]
        : message;
    const parts = await client.chat.completions.create({
        model, stream: true, ...extra,
        messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content }],
    });
    for await (const part of parts) {
        const text = part.choices?.[0]?.delta?.content;
        if (text) yield text;
    }
}

const chatGptThinks = (model: string) => /^(gpt-([5-9]|\d\d)|o\d)/.test(model) && !/chat|pro/.test(model);

/**
 * OpenAI keeps the start of a request by itself, up to the end of the instructions. So these go alone,
 * and hardly anything is written back.
 */
export async function warmChatGpt(client: any, model: string, system: string): Promise<void> {
    if (system.length < CACHE_FROM_CHARS) return;
    await client.chat.completions.create({
        model, max_completion_tokens: 16, ...(chatGptThinks(model) ? { reasoning_effort: 'low' } : {}),
        messages: [{ role: 'system', content: system }],
    });
}

/** Models that think first take "medium" unless told otherwise, which is slow in a live meeting. */
export async function* askChatGpt(client: any, request: AiRequest): Words {
    if (!chatGptThinks(request.model)) return yield* askOpenAi(client, request);
    let started = false;
    try {
        for await (const words of askOpenAi(client, request, { reasoning_effort: 'low' })) {
            started = true;
            yield words;
        }
    } catch (error: any) {
        if (started || error?.status !== 400 || !/reasoning/i.test(`${error.param} ${error.message}`)) throw error;
        yield* askOpenAi(client, request); // this model has other levels
    }
}

export function askGroq(client: any, request: AiRequest): Words {
    const pictures = request.pictures.slice(-GROQ_PICTURES.most);
    const model = pictures.length ? GROQ_PICTURES.model : request.model;
    // Without these, thinking takes time or ends up in the answer
    const extra = /gpt-oss/.test(model) ? { reasoning_effort: 'low', include_reasoning: false }
        : /qwen/.test(model) ? { reasoning_effort: 'none', reasoning_format: 'hidden' } : {};
    return askOpenAi(client, { ...request, model, pictures }, extra);
}

/** The part of a request that Claude keeps for five minutes. Warming up only helps when it is the same in both. */
const claudeSetup = (model: string, system: string) => ({
    model,
    ...(system ? { system: system.length < CACHE_FROM_CHARS ? system : [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] } : {}),
    // These always think first; "low" gets to the answer soonest
    ...(/^claude-[a-z]+-5/.test(model) ? { output_config: { effort: 'low' } } : {}),
});

/** With no tokens to write, Claude reads the instructions, keeps them and stops. */
export async function warmClaude(client: any, model: string, system: string): Promise<void> {
    if (system.length < CACHE_FROM_CHARS) return;
    await client.messages.create({ ...claudeSetup(model, system), max_tokens: 0, messages: [{ role: 'user', content: 'Get ready.' }] });
}

export async function* askClaude(client: any, { model, system, message, pictures }: AiRequest): Words {
    const events = await client.messages.create({
        ...claudeSetup(model, system), stream: true, max_tokens: CLAUDE_MOST_TOKENS,
        messages: [{
            role: 'user',
            content: [
                ...pictures.map(p => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.base64 } })),
                { type: 'text', text: message },
            ],
        }],
    });
    for await (const event of events) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text;
    }
}

/** Gemini 3 thinks at "medium" or "high" by itself, except Flash-Lite, which hardly thinks. */
const thinksLong = (model: string) => /^(models\/)?gemini-3/.test(model) && !/flash-lite/.test(model);

const geminiSetup = (model: string, system: string) => ({
    ...(system ? { systemInstruction: system } : {}),
    ...(thinksLong(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}),
});

/** Gemini may keep the start of a request, but doesn't promise it. */
export async function warmGemini(client: any, model: string, system: string): Promise<void> {
    if (system.length < CACHE_FROM_CHARS) return;
    await client.models.generateContent({
        model, contents: [{ role: 'user', parts: [{ text: 'Get ready.' }] }],
        config: { ...geminiSetup(model, system), maxOutputTokens: 1 },
    });
}

export async function* askGemini(client: any, { model, system, message, pictures }: AiRequest): Words {
    const parts = await client.models.generateContentStream({
        model,
        contents: [{ role: 'user', parts: [{ text: message }, ...pictures.map(p => ({ inlineData: { mimeType: p.type, data: p.base64 } }))] }],
        config: geminiSetup(model, system),
    });
    for await (const part of parts) if (part.text) yield part.text;
}
