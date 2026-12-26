// Ollama runs AI models on this computer. Eagle starts it when it's needed, asks it
// questions, and stops it if Eagle started it.

import { spawn, type ChildProcess } from 'child_process';
import type { AiRequest, Words } from './request';

const SERVER = 'http://127.0.0.1:11434';
const ADDRESS = `${SERVER}/api/tags`;
const START_MS = 30_000;
/**
 * How much a model reads at once, in tokens. Ollama's own default is 4096 on most computers, and it
 * silently drops what doesn't fit, such as the resume. Only two sizes: a change reloads the model.
 */
const ROOM = [16_384, 32_768];
const roomFor = (chars: number) => ROOM.find(tokens => chars / 3 + 2000 < tokens) ?? ROOM[ROOM.length - 1];

let ours: ChildProcess | null = null;

async function answers(): Promise<boolean> {
    try {
        return (await fetch(ADDRESS, { signal: AbortSignal.timeout(1000) })).ok;
    } catch {
        return false;
    }
}

/** True once Ollama answers. False if it isn't installed or doesn't start in time. */
export async function ensureOllama(): Promise<boolean> {
    if (await answers()) return true;
    if (!ours) {
        const child = spawn('ollama', ['serve'], { windowsHide: true, stdio: 'ignore' });
        const gone = () => { if (ours === child) ours = null; };
        child.on('error', error => { console.warn('[Ollama] Could not be started:', error.message); gone(); });
        child.on('exit', gone);
        ours = child;
    }
    for (const end = Date.now() + START_MS; ours && Date.now() < end;) {
        await new Promise(resolve => setTimeout(resolve, 500));
        if (await answers()) return true;
    }
    return false;
}

export function stopOllama(): void {
    const child = ours;
    ours = null;
    if (!child?.pid) return;
    // On Windows, ending the server would leave its model processes running
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
    else child.kill();
}

/** The names of the models that are installed. Empty when Ollama isn't running. */
export async function ollamaModels(): Promise<string[]> {
    try {
        const reply = await fetch(ADDRESS, { signal: AbortSignal.timeout(1000) });
        return ((await reply.json()).models ?? []).map((m: { name: string }) => m.name);
    } catch {
        return [];
    }
}

export async function* askOllama({ model, system, message, pictures }: AiRequest, send: typeof fetch = fetch): Words {
    const reply = await send(`${SERVER}/api/chat`, {
        method: 'POST',
        body: JSON.stringify({
            model, stream: true,
            options: { num_ctx: roomFor(system.length + message.length) },
            messages: [
                ...(system ? [{ role: 'system', content: system }] : []),
                { role: 'user', content: message, ...(pictures.length ? { images: pictures.map(p => p.base64) } : {}) },
            ],
        }),
    }).catch(() => { throw new Error('Ollama is not running. Start it, or pick another model in Settings.'); });
    if (!reply.ok || !reply.body) {
        const reason = await reply.json().then((r: any) => r.error, () => '');
        throw Object.assign(new Error(`Ollama: ${reason || `error ${reply.status}`}`), { status: reply.status });
    }
    for await (const line of lines(reply.body)) {
        const part = JSON.parse(line);
        if (part.error) throw new Error(`Ollama: ${part.error}`);
        if (part.message?.content) yield part.message.content;
    }
}

/** Whole lines only: a line can arrive in several pieces. */
export async function* lines(pieces: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>): Words {
    const decoder = new TextDecoder();
    let rest = '';
    for await (const piece of pieces as AsyncIterable<Uint8Array>) {
        const parts = (rest + decoder.decode(piece, { stream: true })).split('\n');
        rest = parts.pop()!;
        yield* parts.filter(line => line.trim());
    }
    if (rest.trim()) yield rest;
}
