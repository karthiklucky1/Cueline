// Speech services without a live connection: each sentence is uploaded as a short WAV file.

import { Listener } from './Listener';
import { loudest, seconds, toWav } from './sound';
import type { LanguageOption } from '../config/languages';

export interface UploadService {
    name: string;
    request(wav: Buffer, language: LanguageOption, terms: string[]): { url: string; headers: Record<string, string>; body: FormData | Buffer };
    read(answer: any): string;
}

const RATE = 16000;
const LONGEST_SECONDS = 15;
const SHORTEST_SECONDS = 0.25;
/** Whisper-like models invent words for near-silence, so don't send it. */
const QUIET = 60;
const TIMEOUT_MS = 20_000;

export async function upload(service: UploadService, pcm: Buffer, language: LanguageOption, terms: string[] = [], fetcher: typeof fetch = fetch): Promise<string> {
    const { url, headers, body } = service.request(toWav(pcm, RATE), language, terms);
    const answer = await fetcher(url, { method: 'POST', headers, body: body as BodyInit, signal: AbortSignal.timeout(TIMEOUT_MS) })
        .catch((error: Error) => { throw new Error(`Can't reach ${service.name} (${error.message}).`); });
    const raw = await answer.text();
    let data: any = {};
    try { data = JSON.parse(raw); } catch { /* not JSON; the status says enough */ }
    if (!answer.ok) {
        const detail = data?.error?.message ?? data?.message ?? (typeof data?.error === 'string' ? data.error : '');
        throw new Error(`${service.name} answered with ${answer.status}${detail ? `: ${detail}` : ''}`);
    }
    return service.read(data).trim();
}

export class UploadListener extends Listener {
    private parts: Buffer[] = [];
    private length = 0;
    /** Uploads run one after another, so sentences stay in order. */
    private queue: Promise<void> = Promise.resolve();

    constructor(private readonly service: UploadService, private readonly options: { pauseMs?: number; terms?: () => string[]; fetcher?: typeof fetch } = {}) {
        super(RATE, options.pauseMs ?? 0);
    }

    protected onSound(pcm: Buffer, blank: boolean): void {
        if (blank && !this.inSpeech) return;
        this.parts.push(pcm);
        this.length += pcm.length;
        if (this.length >= LONGEST_SECONDS * RATE * 2) this.send();
    }

    protected onPause(): void { this.send(); }
    protected override onStop(): void { this.send(); }

    private send(): void {
        const pcm = Buffer.concat(this.parts);
        this.parts = [];
        this.length = 0;
        if (seconds(pcm, RATE) < SHORTEST_SECONDS || loudest(pcm, RATE) < QUIET) return;
        const language = this.language;
        const terms = language.iso639 === 'en' ? this.options.terms?.() ?? [] : [];
        this.queue = this.queue.then(async () => {
            try {
                this.heard(await upload(this.service, pcm, language, terms, this.options.fetcher), true);
            } catch (error) {
                this.fail(error instanceof Error ? error.message : String(error));
            }
        });
    }
}
