// What every speech service shares: rate conversion, language, and noticing pauses.

import { EventEmitter } from 'events';
import { RECOGNITION_LANGUAGES, type LanguageOption } from '../config/languages';
import { RateChanger, isBlank } from './sound';
import type { Heard, SpeechListener } from './types';

export abstract class Listener extends EventEmitter implements SpeechListener {
    protected running = false;
    protected language: LanguageOption = RECOGNITION_LANGUAGES['english-us'];
    private changer: RateChanger;
    private pauseTimer: NodeJS.Timeout | null = null;
    /** True from the first sound after a pause until the next pause. */
    protected inSpeech = false;

    /**
     * @param rate the rate the service gets
     * @param pauseMs how long to wait after the speaker stops, in case they go on
     */
    constructor(protected readonly rate: number, private readonly pauseMs: number) {
        super();
        this.changer = new RateChanger(48000, rate);
    }

    start(): void {
        if (this.running) return;
        this.running = true;
        this.onStart();
    }

    stop(): void {
        if (!this.running) return;
        this.cancelPause();
        this.onStop();
        this.running = false;
        this.inSpeech = false;
        this.changer = new RateChanger(this.changer.from, this.rate);
    }

    write(pcm: Buffer): void {
        if (!this.running || pcm.length < 2) return;
        const blank = isBlank(pcm);
        if (!blank) {
            this.cancelPause();
            this.inSpeech = true;
        }
        const sound = this.changer.push(pcm);
        if (sound.length > 0) this.onSound(sound, blank);
    }

    setSampleRate(rate: number): void {
        if (rate > 0 && rate !== this.changer.from) this.changer = new RateChanger(rate, this.rate);
    }

    setRecognitionLanguage(key: string): void {
        const language = RECOGNITION_LANGUAGES[key];
        if (!language || language === this.language) return;
        this.language = language;
        if (this.running) this.onLanguageChange();
    }

    notifySpeechEnded(): void {
        if (!this.running || !this.inSpeech) return;
        this.cancelPause();
        if (this.pauseMs === 0) this.finalize();
        else this.pauseTimer = setTimeout(() => this.finalize(), this.pauseMs);
    }

    finalize(): void {
        this.cancelPause();
        if (!this.running || !this.inSpeech) return;
        this.inSpeech = false;
        this.onPause();
    }

    setCredentials(_path: string): void { /* only Google uses a file */ }

    protected heard(text: string, isFinal: boolean, confidence = 1): void {
        const clean = text.replace(/\s+/g, ' ').trim();
        if (clean) this.emit('transcript', { text: clean, isFinal, confidence } satisfies Heard);
    }

    protected fail(message: string): void {
        this.emit('error', new Error(message));
    }

    private cancelPause(): void {
        if (this.pauseTimer) clearTimeout(this.pauseTimer);
        this.pauseTimer = null;
    }

    protected onStart(): void { /* optional */ }
    protected onStop(): void { /* optional */ }
    protected onLanguageChange(): void { /* optional */ }
    protected abstract onSound(pcm: Buffer, blank: boolean): void;
    protected abstract onPause(): void;
}
