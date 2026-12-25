export type SoundKind = 'microphone' | 'computer';

/** Exactly one of `sound`, `paused` and `problem` is set. */
export interface Message {
    /** 16-bit mono samples, little endian */
    sound?: Buffer;
    /** Samples per second of `sound` */
    rate?: number;
    /** The speaker stopped talking */
    paused?: boolean;
    problem?: string;
}

export function listDevices(kind: SoundKind): { id: string; name: string }[];

export class Recorder {
    constructor(kind: SoundKind, device?: string);
    start(listener: (message: Message) => void): void;
    stop(): void;
}
