// The sound of a meeting: records both sides, has each turned into text, and removes the
// echo you get without headphones, when your microphone also hears the other side.
import { EchoFilter } from '../autodetect/echoFilter';
import type { Heard, SpeechListener } from '../speech';
import type { record, SoundKind } from './recorder';

export type Side = 'interviewer' | 'user';

/** Counts what a practice interview wants to know. */
export interface Practice {
    isPracticeRunning(): boolean;
    practiceSystemAudio(samples: number, hasSound: boolean): void;
    practiceOtherSide(text: string, final: boolean): void;
    practiceMicLine(text: string): void;
    practiceEchoDropped(): void;
}

export interface Host {
    record: typeof record;
    createSpeech(side: Side): SpeechListener;
    onText(side: Side, words: Heard): void;
    onProblem(where: string, error: Error): void;
    practice(): Practice | null;
}

const KIND: Record<Side, SoundKind> = { interviewer: 'computer', user: 'microphone' };
const NAMES: Record<Side, { sound: string; text: string }> = {
    interviewer: { sound: "The other side's sound", text: 'Speech-to-text (other side)' },
    user: { sound: 'Your microphone', text: 'Speech-to-text (your mic)' },
};
const SIDES: Side[] = ['interviewer', 'user'];

const STILL_SOUNDING_MS = 1000;
const WORDS_STILL_COMING_MS = 6000;
// A finished line of yours is checked for echo after the first wait, and again while the other side is busy
const FIRST_CHECK_MS = 700;
const NEXT_CHECK_MS = 300;
const LAST_CHECK_MS = 5000;

export class MeetingSound {
    private readonly echo = new EchoFilter();
    private speech: Partial<Record<Side, SpeechListener>> = {};
    private stops: (() => void)[] = [];
    private devices: Partial<Record<Side, string>> = {};
    private soundAt = 0;
    private wordsSince = 0;
    private rate = 0;
    private checks = new Set<NodeJS.Timeout>();

    constructor(private readonly host: Host) { }

    get on(): boolean { return this.stops.length > 0; }
    /** Samples per second of the other side's sound, or 0 before any came. */
    get otherSideRate(): number { return this.rate; }

    start(devices = this.devices): void {
        this.stop();
        this.devices = devices;
        this.echo.reset();
        this.soundAt = this.wordsSince = this.rate = 0;
        for (const side of SIDES) {
            this.connect(side);
            this.stops.push(this.host.record(KIND[side], devices[side], m => {
                if (m.sound) this.pass(side, m.sound, m.rate!);
                else if (m.paused) this.speech[side]?.notifySpeechEnded();
                else if (m.problem) this.host.onProblem(NAMES[side].sound, new Error(m.problem));
            }));
        }
    }

    stop(): void {
        for (const stop of this.stops.splice(0)) stop();
        for (const side of SIDES) this.disconnect(side);
        this.checks.forEach(clearTimeout);
        this.checks.clear();
    }

    /** The speech service, its key or the language changed. Recording goes on. */
    reconnect(): void {
        if (!this.on) return;
        for (const side of SIDES) {
            this.disconnect(side);
            this.connect(side);
        }
    }

    /** Asks for the last words of your own voice now, without waiting for a pause. */
    finishMine(): void { this.speech.user?.finalize(); }

    private connect(side: Side): void {
        const speech = this.host.createSpeech(side);
        speech.on('transcript', (words: Heard) => (side === 'user' ? this.mine(words) : this.theirs(words)));
        speech.on('error', (e: Error) => this.host.onProblem(NAMES[side].text, e));
        this.speech[side] = speech;
        speech.start();
    }

    private disconnect(side: Side): void {
        this.speech[side]?.removeAllListeners();
        this.speech[side]?.on('error', () => { }); // a late error must not crash the app
        this.speech[side]?.stop();
        delete this.speech[side];
    }

    private pass(side: Side, sound: Buffer, rate: number): void {
        if (side === 'interviewer') {
            this.rate = rate;
            const real = sound.some(byte => byte !== 0); // silence comes as zeros
            if (real) this.soundAt = Date.now();
            const practice = this.host.practice();
            if (practice?.isPracticeRunning()) practice.practiceSystemAudio(sound.length / 2, real);
        }
        this.speech[side]?.setSampleRate(rate);
        this.speech[side]?.write(sound);
    }

    private theirs(words: Heard): void {
        this.echo.noteOtherSide(words.text, words.isFinal);
        this.wordsSince = words.isFinal ? 0 : this.wordsSince || Date.now();
        this.host.practice()?.practiceOtherSide(words.text, words.isFinal);
        this.host.onText('interviewer', words);
    }

    private theyAreBusy(): boolean {
        const now = Date.now();
        return now - this.soundAt < STILL_SOUNDING_MS || (this.wordsSince > 0 && now - this.wordsSince < WORDS_STILL_COMING_MS);
    }

    private mine(words: Heard): void {
        if (words.isFinal) this.check(words, FIRST_CHECK_MS);
        // Unfinished words while they talk are most likely their voice from your speakers
        else if (!this.theyAreBusy() && !this.echo.isEcho(words.text)) this.host.onText('user', words);
    }

    /** Their words can arrive later than their echo, so a line of yours waits until they are done. */
    private check(words: Heard, at: number): void {
        const timer = setTimeout(() => {
            this.checks.delete(timer);
            if (this.echo.isEcho(words.text)) {
                this.host.practice()?.practiceEchoDropped();
            } else if (this.theyAreBusy() && at < LAST_CHECK_MS) {
                this.check(words, at + NEXT_CHECK_MS);
            } else {
                this.host.practice()?.practiceMicLine(words.text);
                this.host.onText('user', words);
            }
        }, at === FIRST_CHECK_MS ? FIRST_CHECK_MS : NEXT_CHECK_MS);
        this.checks.add(timer);
    }
}
