// An AI service of the user's own, described by a curl command with places to fill in.

import curlToJson from '@bany/curl-to-json';
import type { AiRequest } from './request';

export interface OwnService {
    name: string;
    curlCommand: string;
    /** Where the answer is in the reply, for example choices[0].message.content */
    responsePath?: string;
}

/** {{TEXT}} is everything in one; the others are the separate parts. */
function values({ system, message, pictures }: AiRequest, command: string): Record<string, string> {
    const all = system ? `${system}\n\n${message}` : message;
    // Without a place for the instructions, they go along with the message
    const user = command.includes('{{SYSTEM_PROMPT}}') ? message : all;
    return { TEXT: all, PROMPT: all, SYSTEM_PROMPT: system, USER_MESSAGE: user, CONTEXT: '', IMAGE_BASE64: pictures[0]?.base64 ?? '' };
}

/** Fills in the places in text, lists and objects. */
export function fillIn(target: any, parts: Record<string, string>, convert: (value: string) => string = v => v): any {
    if (typeof target === 'string') return target.replace(/\{\{(\w+)\}\}/g, (place, name) => name in parts ? convert(parts[name]) : place);
    if (Array.isArray(target)) return target.map(item => fillIn(item, parts, convert));
    if (target && typeof target === 'object') return Object.fromEntries(Object.entries(target).map(([k, v]) => [k, fillIn(v, parts, convert)]));
    return target;
}

export function atPath(value: any, path: string): any {
    return path.split(/[.[\]]+/).filter(Boolean).reduce((inner, key) => inner?.[key], value);
}

const USUAL_PATHS = ['choices[0].message.content', 'choices[0].text', 'content[0].text', 'candidates[0].content.parts[0].text', 'message.content', 'response', 'text', 'output', 'result', 'answer'];

export function findAnswer(reply: any, path?: string): string {
    if (typeof reply === 'string') return reply;
    for (const place of path ? [path] : USUAL_PATHS) {
        const found = atPath(reply, place);
        if (typeof found === 'string' && found) return found;
    }
    throw new Error(path ? `The reply has no text at "${path}".` : 'The answer was not found in the reply. Fill in where the answer is, in Settings.');
}

export async function askOwnService(service: OwnService, request: AiRequest, send: typeof fetch = fetch): Promise<string> {
    const command: any = curlToJson(service.curlCommand);
    const parts = values(request, service.curlCommand);
    const body = fillIn(command.data, parts);
    const reply = await send(fillIn(command.url, parts, encodeURIComponent), {
        method: command.method || (body ? 'POST' : 'GET'),
        headers: fillIn(command.header ?? {}, parts),
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
    });
    const text = await reply.text();
    let content: any = text;
    try { content = JSON.parse(text); } catch { /* plain text is fine too */ }
    if (!reply.ok) {
        const reason = atPath(content, 'error.message') || (typeof content?.error === 'string' && content.error) || text.slice(0, 160);
        throw Object.assign(new Error(`${service.name}: ${reason || `error ${reply.status}`}`), { status: reply.status });
    }
    return findAnswer(content, service.responsePath);
}
