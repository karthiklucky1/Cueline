// Asks a service which models an account can use, and keeps the ones that can chat.

import type { CloudService } from './models';

export interface ListedModel { id: string; label: string }
type Fetch = (address: string, options: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });

const LISTS: Record<CloudService, { address: string; headers(key: string): Record<string, string> }> = {
    openai: { address: 'https://api.openai.com/v1/models', headers: bearer },
    groq: { address: 'https://api.groq.com/openai/v1/models', headers: bearer },
    claude: { address: 'https://api.anthropic.com/v1/models?limit=100', headers: key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }) },
    gemini: { address: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', headers: key => ({ 'x-goog-api-key': key }) },
};

const NOT_CHAT = /audio|realtime|image|tts|speech|transcri|whisper|orpheus|embed|moderation|guard|safeguard|search|codex|instruct$|banana|computer|robotics|live|omni|aqa|sora|dall/i;

export async function listModels(service: CloudService, key: string, get: Fetch = fetch): Promise<ListedModel[]> {
    const { address, headers } = LISTS[service];
    const reply = await get(address, { headers: headers(key), signal: AbortSignal.timeout(15_000) });
    const body = await reply.json().catch(() => ({}));
    if (!reply.ok) throw Object.assign(new Error(body?.error?.message || `The service answered with error ${reply.status}.`), { status: reply.status });

    const found: ListedModel[] = service === 'gemini'
        ? (body.models ?? [])
            .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
            .map((m: any) => ({ id: String(m.name).replace(/^models\//, ''), label: m.displayName || m.name }))
        : (body.data ?? []).map((m: any) => ({ id: String(m.id), label: m.display_name || m.id }));
    return found
        .filter(m => !NOT_CHAT.test(m.id) && (service !== 'openai' || /^(gpt-|chat|o\d)/.test(m.id)) && (service !== 'gemini' || /^gemini-/.test(m.id)))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** The best stand-in for a model the account doesn't have: quick ones first, newest first. */
export function standIn(service: CloudService, ids: string[], usual: string): string | null {
    if (ids.includes(usual)) return usual;
    const newestFirst = [...ids].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    const quick: Record<CloudService, RegExp> = { openai: /mini|luna|terra/, claude: /sonnet/, groq: /gpt-oss|llama/, gemini: /flash/ };
    return newestFirst.find(id => quick[service].test(id)) ?? newestFirst[0] ?? null;
}
