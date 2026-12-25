import type { EventEmitter } from 'events';
import type { LanguageOption } from '../config/languages';

export interface Heard {
    text: string;
    isFinal: boolean;
    confidence: number;
}

/**
 * One listener for one side of the call. Emits 'transcript' (Heard) and 'error' (Error).
 * Sound may be written at any time; it is ignored while stopped.
 */
export interface SpeechListener extends EventEmitter {
    start(): void;
    stop(): void;
    write(pcm: Buffer): void;
    /** The rate of the sound given to write(). */
    setSampleRate(rate: number): void;
    setRecognitionLanguage(key: string): void;
    /** The capture module heard the speaker stop. */
    notifySpeechEnded(): void;
    /** Turn what was heard so far into final text now. */
    finalize(): void;
    /** Google only: path of the service account file. */
    setCredentials(path: string): void;
}

export interface SpeechSetup {
    language: LanguageOption;
    /** Names and tools from the resume and job description, to spell them right. */
    terms: string[];
}
