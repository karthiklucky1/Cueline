// Picks and builds the speech-to-text service. See docs/SPEECH.md.

import WebSocket from 'ws';
import { RECOGNITION_LANGUAGES } from '../config/languages';
import { GoogleListener } from './GoogleListener';
import { LiveListener, type LiveService } from './LiveListener';
import { UploadListener, upload, type UploadService } from './UploadListener';
import { deepgram, elevenLabs, openAi, soniox } from './liveServices';
import { azure, groq, openAiUpload, watson } from './uploadServices';
import type { SpeechListener } from './types';

export type { Heard, SpeechListener } from './types';
export type SpeechProvider = 'google' | 'groq' | 'openai' | 'deepgram' | 'elevenlabs' | 'azure' | 'ibmwatson' | 'soniox';

export interface SpeechChoice {
    provider: SpeechProvider;
    key?: string;
    region?: string;
    model?: string;
}

const LIVE: Partial<Record<SpeechProvider, (key: string) => LiveService>> = { deepgram, soniox, elevenlabs: elevenLabs, openai: openAi };

function uploadService({ provider, key = '', region, model }: SpeechChoice): UploadService | null {
    switch (provider) {
        case 'groq': return groq(key, model || undefined);
        case 'openai': return openAiUpload(key);
        case 'azure': return azure(key, region || undefined);
        case 'ibmwatson': return watson(key, region || undefined);
        default: return null;
    }
}

/** Without a key for the chosen service, Google is used. */
export function createSpeech(choice: SpeechChoice, options: { pauseMs?: number; terms?: () => string[] } = {}): SpeechListener {
    const { provider, key } = choice;
    if (provider !== 'google' && !key) console.warn(`[Speech] No API key for ${provider}; using Google`);
    if (provider === 'google' || !key) return new GoogleListener(options);
    const service = uploadService(choice);
    const live = LIVE[provider];
    if (live) {
        return new LiveListener(live(key), {
            ...options,
            backup: service ? () => new UploadListener(service, options) : undefined,
        });
    }
    if (!service) throw new Error(`Unknown speech service: ${provider}`);
    return new UploadListener(service, options);
}

/** Settings > Test: does the service accept this key? Throws with the reason if not. */
export async function testSpeechKey(choice: SpeechChoice): Promise<void> {
    const key = (choice.key ?? '').trim();
    if (!key) throw new Error('Enter an API key first.');
    const live = LIVE[choice.provider];
    if (live && choice.provider !== 'openai') return testLive(live(key));
    const service = uploadService({ ...choice, key });
    if (!service) throw new Error('This service has no key to test.');
    await upload(service, Buffer.alloc(16000), RECOGNITION_LANGUAGES['english-us']);
}

/** Connects and says hello. A bad key is refused at once; a good one just stays connected. */
function testLive(service: LiveService): Promise<void> {
    const call = service.call({ language: RECOGNITION_LANGUAGES['english-us'], terms: [] });
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(call.url, { headers: call.headers, handshakeTimeout: 10_000 });
        let calm: NodeJS.Timeout | undefined;
        const done = (error?: Error) => {
            clearTimeout(calm);
            if (error) reject(error);
            else resolve();
            socket.close();
        };
        socket.on('open', () => {
            if (call.hello) socket.send(call.hello);
            socket.send(call.sound(Buffer.alloc(3200)));
            calm = setTimeout(() => done(), 2000);
        });
        socket.on('message', data => {
            let problem;
            try { problem = call.read(JSON.parse(String(data))).find(news => news.kind === 'problem'); } catch { return; }
            if (problem && problem.kind === 'problem') done(new Error(problem.message));
        });
        socket.on('unexpected-response', (request, response) => {
            response.resume();
            request.destroy();
            const status = response.statusCode ?? 0;
            done(new Error(status === 401 || status === 403 ? 'The API key was refused.' : `${service.name} answered with ${status}.`));
        });
        socket.on('error', error => done(error));
        socket.on('close', () => done(new Error(`${service.name} closed the connection.`)));
    });
}
