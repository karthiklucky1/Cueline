// Speech services that keep a WebSocket open. What differs between them is in liveServices.ts.

import WebSocket from 'ws';
import { Listener } from './Listener';
import type { SpeechListener, SpeechSetup } from './types';

/** What a service's message means for us. */
export type LiveNews =
    | { kind: 'text'; text: string; isFinal: boolean; confidence?: number }
    /** `stop`: trying again won't help (bad key, no credit). `setup`: our settings were refused. */
    | { kind: 'problem'; message: string; type: 'stop' | 'setup' | 'retry' };

/** One connection's worth of protocol. Made fresh for every connection, so it may keep state. */
export interface LiveCall {
    url: string;
    headers: Record<string, string>;
    /** First message after connecting. */
    hello?: string;
    /** Collect at least this much sound per message. */
    chunkMs?: number;
    sound(pcm: Buffer): string | Buffer;
    /** Message that asks for final text now. */
    pause: string;
    keepAlive?: { message: string; everyMs: number };
    goodbye?: string;
    read(message: any): LiveNews[];
}

export interface LiveService {
    name: string;
    rate: number;
    call(setup: SpeechSetup): LiveCall;
}

/** The part of a WebSocket used here; tests pass their own. */
export interface Socket {
    on(event: string, handler: (...args: any[]) => void): unknown;
    send(data: string | Buffer): void;
    close(): void;
}

export interface LiveOptions {
    pauseMs?: number;
    terms?: () => string[];
    connect?: (url: string, headers: Record<string, string>) => Socket;
    /** Used when the live service refuses us for a reason other than the key. */
    backup?: () => SpeechListener;
    firstRetryMs?: number;
}

const KEEP_SECONDS = 30;
const LONGEST_RETRY_MS = 30_000;
const TELL_AFTER_FAILURES = 3;

function openSocket(url: string, headers: Record<string, string>): Socket {
    return new WebSocket(url, { headers, handshakeTimeout: 10_000 });
}

export class LiveListener extends Listener {
    private socket: Socket | null = null;
    private call: LiveCall | null = null;
    private open = false;
    /** Sound and pauses that wait for the connection. */
    private waiting: (Buffer | 'pause')[] = [];
    private batch: Buffer[] = [];
    private failures = 0;
    private retryTimer: NodeJS.Timeout | null = null;
    private keepAliveTimer: NodeJS.Timeout | null = null;
    private useTerms = true;
    private sentTerms = false;
    /** Latest live text that has no final version yet. */
    private unfinished = '';
    private backup: SpeechListener | null = null;
    private captureRate = 48000;
    private languageKey = 'english-us';

    constructor(private readonly service: LiveService, private readonly options: LiveOptions = {}) {
        super(service.rate, options.pauseMs ?? 0);
    }

    // ---- Everything goes to the backup once it has taken over ----

    override start(): void {
        if (this.backup) this.backup.start();
        else super.start();
    }

    override stop(): void {
        if (this.backup) this.backup.stop();
        super.stop();
    }

    override write(pcm: Buffer): void {
        if (this.backup) this.backup.write(pcm);
        else super.write(pcm);
    }

    override setSampleRate(rate: number): void {
        this.captureRate = rate;
        this.backup?.setSampleRate(rate);
        super.setSampleRate(rate);
    }

    override setRecognitionLanguage(key: string): void {
        this.languageKey = key;
        this.backup?.setRecognitionLanguage(key);
        super.setRecognitionLanguage(key);
    }

    override notifySpeechEnded(): void {
        if (this.backup) this.backup.notifySpeechEnded();
        else super.notifySpeechEnded();
    }

    override finalize(): void {
        if (this.backup) this.backup.finalize();
        else super.finalize();
    }

    // ---- Listening ----

    protected onStart(): void {
        this.failures = 0;
        this.connect();
    }

    protected onStop(): void {
        this.flushBatch();
        this.hangUp(true);
        this.waiting = [];
    }

    protected onLanguageChange(): void {
        if (this.backup) return;
        this.flushBatch();
        this.hangUp(true);
        this.connect();
    }

    protected onSound(pcm: Buffer, blank: boolean): void {
        if (!this.open && blank) return; // no need to replay silence later
        this.batch.push(pcm);
        const size = this.batch.reduce((sum, part) => sum + part.length, 0);
        if (size >= ((this.call?.chunkMs ?? 0) / 1000) * this.rate * 2) this.flushBatch();
    }

    protected onPause(): void {
        this.flushBatch();
        this.deliver('pause');
    }

    private flushBatch(): void {
        if (this.batch.length === 0) return;
        const pcm = Buffer.concat(this.batch);
        this.batch = [];
        this.deliver(pcm);
    }

    private deliver(item: Buffer | 'pause'): void {
        if (this.open && this.socket && this.call) {
            this.socket.send(item === 'pause' ? this.call.pause : this.call.sound(item));
            return;
        }
        this.waiting.push(item);
        let bytes = this.waiting.reduce((sum, w) => sum + (w === 'pause' ? 0 : w.length), 0);
        while (bytes > KEEP_SECONDS * this.rate * 2) {
            const oldest = this.waiting.shift()!;
            if (oldest !== 'pause') bytes -= oldest.length;
        }
    }

    // ---- The connection ----

    private connect(): void {
        const english = this.language.iso639 === 'en';
        const terms = this.useTerms && english ? this.options.terms?.() ?? [] : [];
        this.sentTerms = terms.length > 0;
        const call = this.service.call({ language: this.language, terms });
        const socket = (this.options.connect ?? openSocket)(call.url, call.headers);
        this.call = call;
        this.socket = socket;
        const current = () => this.socket === socket;

        socket.on('open', () => {
            if (!current()) return;
            this.open = true;
            if (call.hello) socket.send(call.hello);
            const waiting = this.waiting;
            this.waiting = [];
            waiting.forEach(item => this.deliver(item));
            if (call.keepAlive) {
                const { message, everyMs } = call.keepAlive;
                this.keepAliveTimer = setInterval(() => socket.send(message), everyMs);
            }
        });
        socket.on('message', (data: unknown) => {
            if (!current()) return;
            let message: unknown;
            try { message = JSON.parse(String(data)); } catch { return; }
            for (const news of call.read(message)) {
                if (!current()) return;
                this.handle(news);
            }
        });
        // The server answered the connection request with an ordinary HTTP error.
        socket.on('unexpected-response', (request: any, response: any) => {
            const status = Number(response?.statusCode) || 0;
            response?.resume?.();
            request?.destroy?.();
            if (!current()) return;
            if (status === 401 || status === 403) this.giveUp(`${this.service.name} refused the API key (${status}). Check it in Settings.`, false);
            else if (status === 402) this.giveUp(`${this.service.name} says the account is out of credit (402).`, false);
            else if (status === 400 || status === 404) this.settingsRefused(`${this.service.name} refused the connection (${status}).`);
            else this.lost(`${this.service.name} answered with ${status}.`);
        });
        socket.on('error', (error: Error) => { if (current()) this.lost(error.message); });
        socket.on('close', () => { if (current()) this.lost('the connection closed'); });
    }

    private handle(news: LiveNews): void {
        if (news.kind === 'text') {
            this.failures = 0;
            this.unfinished = news.isFinal ? '' : news.text;
            this.heard(news.text, news.isFinal, news.confidence);
        } else if (news.type === 'stop') {
            this.giveUp(`${this.service.name}: ${news.message}`, false);
        } else if (news.type === 'setup') {
            this.settingsRefused(`${this.service.name}: ${news.message}`);
        } else {
            this.lost(news.message);
        }
    }

    /** The special terms are the likeliest reason, so try once without them. */
    private settingsRefused(message: string): void {
        if (this.sentTerms) {
            this.useTerms = false;
            this.hangUp(false);
            this.connect();
        } else {
            this.giveUp(message, true);
        }
    }

    private lost(reason: string): void {
        this.hangUp(false);
        if (!this.running) return;
        this.failures++;
        if (this.failures === TELL_AFTER_FAILURES) this.fail(`Can't reach ${this.service.name} (${reason}). Still trying.`);
        const wait = Math.min(LONGEST_RETRY_MS, (this.options.firstRetryMs ?? 1000) * 2 ** (this.failures - 1));
        this.retryTimer = setTimeout(() => this.connect(), wait);
    }

    private giveUp(message: string, tryBackup: boolean): void {
        const waiting = this.waiting;
        this.hangUp(false);
        this.waiting = [];
        if (!tryBackup || !this.options.backup) {
            this.fail(message);
            return;
        }
        console.warn(`[Speech] ${message} Using the backup.`);
        const backup = this.options.backup();
        backup.on('transcript', heard => this.emit('transcript', heard));
        backup.on('error', error => this.emit('error', error));
        backup.setRecognitionLanguage(this.languageKey);
        backup.start();
        backup.setSampleRate(this.rate);
        for (const item of waiting) {
            if (item === 'pause') backup.finalize();
            else backup.write(item);
        }
        backup.setSampleRate(this.captureRate);
        this.backup = backup;
    }

    /** Leaves the current connection. Live text without a final version is kept as final. */
    private hangUp(polite: boolean): void {
        if (this.retryTimer) clearTimeout(this.retryTimer);
        if (this.keepAliveTimer) clearInterval(this.keepAliveTimer);
        this.retryTimer = this.keepAliveTimer = null;
        const { socket, call, open } = this;
        this.socket = null;
        this.call = null;
        this.open = false;
        if (socket) {
            socket.on('error', () => { /* closing anyway */ });
            try {
                if (polite && open && call?.goodbye !== undefined) socket.send(call.goodbye);
                socket.close();
            } catch { /* already closed */ }
        }
        const text = this.unfinished;
        this.unfinished = '';
        if (text) this.heard(text, true);
    }
}
