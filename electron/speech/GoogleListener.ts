// Google Cloud Speech-to-Text. One request per stretch of talking: ending the request at a pause
// gives the final text right away, and no request comes near Google's 5 minute limit.

import { Listener } from './Listener';
import type { EnglishVariant, LanguageOption } from '../config/languages';

export interface GoogleRequest {
    write(pcm: Buffer): void;
    end(): void;
    destroy(): void;
    on(event: string, handler: (value: any) => void): unknown;
}

const RATE = 16000;
const LONGEST_MS = 4 * 60_000;
const OUT_OF_TIME = 11;

export function googleConfig(language: LanguageOption) {
    return {
        config: {
            encoding: 'LINEAR16' as const,
            sampleRateHertz: RATE,
            audioChannelCount: 1,
            languageCode: language.bcp47,
            alternativeLanguageCodes: ((language as EnglishVariant).alternates ?? []).slice(0, 3),
            enableAutomaticPunctuation: true,
            model: 'latest_long',
        },
        interimResults: true,
    };
}

function connect(file: string | undefined, language: LanguageOption): GoogleRequest {
    // Loaded on first use: the Google library is large and most people use another service
    const { SpeechClient } = require('@google-cloud/speech');
    const client = new SpeechClient(file ? { keyFilename: file } : undefined);
    const request = client.streamingRecognize(googleConfig(language));
    request.on('close', () => client.close().catch((): void => undefined));
    return request;
}

export class GoogleListener extends Listener {
    private request: GoogleRequest | null = null;
    private openedAt = 0;
    private file = process.env.GOOGLE_APPLICATION_CREDENTIALS || undefined;

    constructor(private readonly options: { pauseMs?: number; connect?: typeof connect; now?: () => number } = {}) {
        super(RATE, options.pauseMs ?? 0);
    }

    override setCredentials(path: string): void {
        this.file = path || undefined;
        this.finish();
    }

    protected onSound(pcm: Buffer): void {
        if (!this.inSpeech) return;
        const now = (this.options.now ?? Date.now)();
        if (this.request && now - this.openedAt > LONGEST_MS) this.finish();
        if (!this.request) {
            this.openedAt = now;
            this.request = this.open();
        }
        this.request?.write(pcm);
    }

    protected onPause(): void { this.finish(); }
    protected override onStop(): void { this.finish(); }
    protected override onLanguageChange(): void { this.finish(); }

    /** No more sound for this request; its last results still arrive. */
    private finish(): void {
        this.request?.end();
        this.request = null;
    }

    private open(): GoogleRequest | null {
        let request: GoogleRequest;
        try {
            request = (this.options.connect ?? connect)(this.file, this.language);
        } catch (error) {
            this.googleFailed(error);
            return null;
        }
        let unfinished = '';
        request.on('data', (answer: any) => {
            const results: any[] = answer?.results ?? [];
            const best = results[0]?.alternatives?.[0];
            if (!best?.transcript) return;
            if (results[0].isFinal) {
                unfinished = '';
                this.heard(best.transcript, true, best.confidence || 1);
            } else {
                unfinished = results.map(r => r.alternatives?.[0]?.transcript ?? '').join('');
                this.heard(unfinished, false);
            }
        });
        const over = () => {
            if (this.request === request) this.request = null;
            if (unfinished) this.heard(unfinished, true);
            unfinished = '';
        };
        request.on('end', over);
        request.on('error', (error: any) => {
            over();
            request.destroy();
            if (error?.code !== OUT_OF_TIME) this.googleFailed(error);
        });
        return request;
    }

    private googleFailed(error: unknown): void {
        const message = error instanceof Error ? error.message : String(error);
        this.fail(/default credentials|ENOENT|no such file/i.test(message)
            ? 'Google speech needs a service account file. Add it in Settings, or pick another speech service.'
            : `Google speech: ${message}`);
    }
}
