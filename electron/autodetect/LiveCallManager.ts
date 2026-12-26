// Live-call features for Eagle:
//   - automatic answers (spoken questions, "in the chat" / "my screen" cues, new chat messages)
//   - skipping repeated questions
//   - overlay transparency, click-through and pop-up behaviour
//   - the chat-area picker
// Settings are saved in settings.json (electron/storage/settings.ts).

import { MeetingType, agentOf, toMeetingType } from '../meeting/meetingTypes';
import { app, type BrowserWindow } from 'electron';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import { PRACTICE_QUESTIONS, stillAnswering } from './practiceQuestions';
import { PracticeRecorder } from './practiceReport';
import { appSettings } from '../storage/settings';
import { AutoAnswerController, AutoTrigger, AutoSkip, TranscriptInput } from './AutoAnswerController';
import { ChatArea, ChatAreaWatcher, captureDisplay } from './ChatAreaWatcher';
import { CAPTURED, CHAT_CUE, CHAT_NEWS, SCREEN_CUE } from './chatPrompts';
import { classifyQuestion, QuestionType } from './questionDetector';
import { questionGuide, questionText } from '../answers/questionGuide';
import { handle, tell } from '../ipc';
import { pickArea } from '../windows/pickArea';
import { preview } from '../windows/screenshots';

export interface LiveSettings {
    meetingType: MeetingType;
    autoAnswer: boolean;
    autoPopup: boolean;
    overlayOpacity: number;
    clickThrough: boolean;
    chatWatch: boolean;
    chatArea: ChatArea | null;
}

/** What LiveCallManager needs from the app; kept small to avoid importing main.ts. */
export interface LiveCallHost {
    isMeetingActive(): boolean;
    runWhatToAnswer(question: string | undefined, imagePaths: string[] | undefined, hint: string | undefined, short?: boolean): Promise<string | null>;
    /** Null when the pictures ask nothing of the user. `begin` runs just before the answer appears. */
    answerIfAsked(question: string, imagePaths: string[], hint: string, begin: () => void): Promise<string | null>;
    /** The last thing the other side said. */
    getLastQuestion(): string | null;
    getOverlayWindow(): BrowserWindow | null;
    showOverlayInactive(): void;
    /** Undetectable is on: Eagle's windows should stay out of screen shares. */
    isUndetectable(): boolean;
    setOverlayOpacity(opacity: number): void;
    /** A picture of this area, or of the whole screen, without Eagle's own windows. Fails with words for the person. */
    takePicture(area: ChatArea | null): Promise<string>;
    /** Stop the answer that is streaming now (a newer question takes over). */
    replaceAnswer?(): void;
    /** Rates for the practice report: what the speaker device runs at, and what the speech service was told. */
    getAudioRates?(): { systemRate: number; sttRate: number };
}

export const MIN_OPACITY = 0.3;
const OPACITY_STEP = 0.1;

const HINTS: Record<AutoTrigger['kind'], string | undefined> = {
    question: undefined,
    chat: CHAT_CUE,
    screen: SCREEN_CUE,
};
/** "I put it in the chat" right after an answer to that message needs no second answer. */
const JUST_ANSWERED_MS = 15_000;
/** Someone who scrolls through a long message is done by then. */
const SAME_MESSAGE_MS = 60_000;
const MOST_CHAT_PICTURES = 3;

export class LiveCallManager {
    private readonly controller: AutoAnswerController;
    private readonly watcher: ChatAreaWatcher;
    private clickThrough = false;
    private lastChatAnswerAt = 0;
    /** The answer to the newest chat message, while it is being made. */
    private readingChat: Promise<string | null> | null = null;
    private chatPictures: { file: string; at: number }[] = [];
    // Practice mode: the computer reads interview questions aloud
    private practiceRun = 0;
    private practiceChild: ChildProcess | null = null;
    private practiceWake: (() => void) | null = null;
    private practiceRec: PracticeRecorder | null = null;
    private myLastWordAt = 0;

    constructor(private readonly host: LiveCallHost) {
        this.controller = new AutoAnswerController(t => void this.runTrigger(t), s => this.onSkip(s));
        this.watcher = new ChatAreaWatcher(imagePath => void this.onChatChanged(imagePath));
        const s = this.getSettings();
        this.controller.setEnabled(s.autoAnswer);
        this.watcher.setArea(s.chatArea);
        this.host.setOverlayOpacity(s.overlayOpacity);
        this.registerIpc();
    }

    // ---------------------------------------------------------------- settings

    getSettings(): LiveSettings {
        const sm = appSettings();
        const opacity = sm.get('overlayOpacity');
        return {
            meetingType: toMeetingType(sm.get('meetingType')),
            autoAnswer: sm.get('autoAnswer') ?? true,
            autoPopup: sm.get('autoPopup') ?? true,
            overlayOpacity: typeof opacity === 'number' ? clampOpacity(opacity) : 1,
            clickThrough: this.clickThrough,
            chatWatch: sm.get('chatWatch') ?? true,
            chatArea: sm.get('chatArea') ?? null,
        };
    }

    setSetting<K extends keyof LiveSettings>(key: K, value: LiveSettings[K]): void {
        const sm = appSettings();
        switch (key) {
            case 'meetingType':
                sm.set('meetingType', toMeetingType(value));
                break;
            case 'autoAnswer':
                sm.set('autoAnswer', Boolean(value));
                this.controller.setEnabled(Boolean(value));
                break;
            case 'autoPopup':
                sm.set('autoPopup', Boolean(value));
                break;
            case 'overlayOpacity': {
                const v = clampOpacity(Number(value));
                sm.set('overlayOpacity', v);
                this.host.setOverlayOpacity(v);
                break;
            }
            case 'clickThrough':
                this.setClickThrough(Boolean(value));
                break;
            case 'chatWatch':
                sm.set('chatWatch', Boolean(value));
                this.syncWatcher();
                break;
            case 'chatArea':
                sm.set('chatArea', (value as ChatArea | null) ?? null);
                this.watcher.setArea((value as ChatArea | null) ?? null);
                this.syncWatcher();
                break;
        }
        tell('liveSettings', this.getSettings());
    }

    // ---------------------------------------------------------------- meeting

    onMeetingStart(): void {
        this.chatPictures = [];
        this.controller.reset();
        this.syncWatcher();
    }

    /** Listening paused (top bar): stop practice and drop any half-heard question. */
    onListeningPaused(): void {
        this.controller.clearPending();
        this.stopPractice();
    }

    onMeetingEnd(): void {
        this.controller.reset();
        this.watcher.stop();
        this.stopPractice();
    }

    // ---------------------------------------------------------------- practice mode

    /** Read the practice questions aloud, one by one, like an interviewer. */
    startPractice(): { ok: boolean; error?: string } {
        if (!this.host.isMeetingActive()) {
            return { ok: false, error: 'Click Start Eagle first, then start the practice.' };
        }
        this.stopPractice();
        // The questions are interview questions, so the work agent can't answer them well
        if (agentOf(this.getSettings().meetingType) === 'work') this.setSetting('meetingType', 'interview');
        const run = ++this.practiceRun;
        const rec = new PracticeRecorder();
        this.practiceRec = rec;
        void (async () => {
            const total = PRACTICE_QUESTIONS.length;
            for (let i = 0; i < total; i++) {
                if (run !== this.practiceRun || !this.host.isMeetingActive()) return;
                const q = PRACTICE_QUESTIONS[i];
                rec.startQuestion(i + 1, q.text, q.expect);
                tell('practice', { running: true, index: i + 1, total, question: q.text, expect: q.expect });
                await this.speak(q.text);
                if (run !== this.practiceRun) return;
                rec.speechEnded();
                await this.pause(q.waitSeconds * 1000);
                const since = Date.now();
                while (run === this.practiceRun && stillAnswering(this.myLastWordAt, since, Date.now())) await this.pause(500);
            }
            if (run === this.practiceRun) {
                this.practiceRun++;
                this.finishPractice(true);
            }
        })();
        return { ok: true };
    }

    stopPractice(): void {
        this.practiceRun++;
        try { this.practiceChild?.kill(); } catch { /* already gone */ }
        this.practiceChild = null;
        this.practiceWake?.();
        this.practiceWake = null;
        if (this.practiceRec) this.finishPractice(false);
    }

    private finishPractice(finishedAll: boolean): void {
        const rec = this.practiceRec;
        this.practiceRec = null;
        if (!rec) return;
        if (!rec.questions.length) {
            tell('practice', { running: false });
            return;
        }
        const rates = this.host.getAudioRates?.() ?? { systemRate: 0, sttRate: 0 };
        const report = rec.report({ ...rates, finishedAll });
        const summary = rec.summary(rates.sttRate);
        console.log('[Practice] Report\n' + report);
        try {
            fs.writeFileSync(path.join(app.getPath('logs'), 'practice-report.txt'), report + '\n');
        } catch (e) {
            console.warn('[Practice] Could not save the report:', e);
        }
        tell('practice', { running: false, finished: true, summary, report });
    }

    // Practice bookkeeping, fed from the audio pipeline in main.ts
    isPracticeRunning(): boolean { return this.practiceRec !== null; }
    practiceOtherSide(text: string, final: boolean): void { this.practiceRec?.otherSide(text, final); }
    practiceEchoDropped(): void { this.practiceRec?.echoDropped(); }
    practiceMicLine(text: string): void { this.practiceRec?.micLine(text); }
    practiceAiError(message: string): void { this.practiceRec?.aiError(message); }
    practiceSystemAudio(samples: number, hasSound: boolean): void { this.practiceRec?.systemAudio(samples, hasSound); }

    private speak(text: string): Promise<void> {
        return new Promise(resolve => {
            let child: ChildProcess;
            if (process.platform === 'darwin') {
                child = spawn('say', ['-r', '175', text]);
            } else if (process.platform === 'win32') {
                const safe = text.replace(/'/g, "''");
                child = spawn('powershell', ['-NoProfile', '-Command',
                    `Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak('${safe}')`]);
            } else {
                child = spawn('spd-say', ['--wait', text]);
            }
            this.practiceChild = child;
            const done = () => { if (this.practiceChild === child) this.practiceChild = null; resolve(); };
            child.on('exit', done);
            child.on('error', (e) => { console.error('[Practice] Speech failed:', e); done(); });
        });
    }

    private pause(ms: number): Promise<void> {
        return new Promise(resolve => {
            const t = setTimeout(() => { this.practiceWake = null; resolve(); }, ms);
            this.practiceWake = () => { clearTimeout(t); resolve(); };
        });
    }

    onTranscript(segment: TranscriptInput): void {
        if (segment.speaker === 'user') this.myLastWordAt = Date.now();
        this.controller.onTranscript(segment);
    }

    /** You asked for an answer yourself (button or shortcut). */
    onManualAnswer(): void {
        this.controller.markAnsweredNow();
    }

    private syncWatcher(): void {
        const s = this.getSettings();
        const shouldRun = this.host.isMeetingActive() && s.chatWatch && s.autoAnswer && !!s.chatArea;
        if (shouldRun && !this.watcher.isRunning()) this.watcher.start();
        if (!shouldRun && this.watcher.isRunning()) this.watcher.stop();
    }

    // ---------------------------------------------------------------- triggers

    private async runTrigger(trigger: AutoTrigger): Promise<void> {
        if (!this.host.isMeetingActive()) return;
        if (trigger.kind === 'chat') {
            // The chat watcher may have seen this message already
            if (await this.readingChat || Date.now() - this.lastChatAnswerAt < JUST_ANSWERED_MS) return;
        }
        // A new question replaces the answer that may still be streaming
        this.host.replaceAnswer?.();
        let imagePaths: string[] | undefined;
        try {
            if (trigger.kind === 'screen') {
                const file = await captureDisplay();
                if (file) imagePaths = [file];
            } else if (trigger.kind === 'chat') {
                // With a chat area picked, read just that area; otherwise the whole screen.
                const file = this.getSettings().chatArea ? await this.watcher.captureNow() : await captureDisplay();
                if (file) imagePaths = [file];
                this.watcher.acknowledge();
                this.lastChatAnswerAt = Date.now();
            }
        } catch (e) {
            console.error('[LiveCall] Screen capture failed:', e);
        }
        const qtype = trigger.kind === 'question' ? classifyQuestion(trigger.question) : undefined;
        this.practiceRec?.answered(qtype);
        this.notify({ kind: trigger.kind, question: trigger.question, imagePath: imagePaths?.[0], qtype });
        const hint = trigger.kind === 'question' ? questionGuide(trigger.question, this.getSettings().meetingType, qtype) : HINTS[trigger.kind];
        const answer = await this.host.runWhatToAnswer(trigger.question, imagePaths, hint);
        this.practiceRec?.answerResult(!!answer);
    }

    private async onChatChanged(imagePath: string): Promise<void> {
        if (!this.host.isMeetingActive() || !this.getSettings().autoAnswer) return;
        const question = 'New message in the chat';
        const reading = this.host.answerIfAsked(question, this.withRecent(imagePath), CHAT_NEWS, () => {
            this.lastChatAnswerAt = Date.now();
            this.notify({ kind: 'chat', question, imagePath });
        });
        this.readingChat = reading;
        await reading;
        if (this.readingChat === reading) this.readingChat = null;
    }

    /** Scrolling through a long message gives several pictures of it, so the last ones go along. */
    private withRecent(imagePath: string): string[] {
        const now = Date.now();
        this.chatPictures = [...this.chatPictures.filter(p => now - p.at < SAME_MESSAGE_MS), { file: imagePath, at: now }].slice(-MOST_CHAT_PICTURES);
        return this.chatPictures.map(p => p.file);
    }

    /** The Capture button or shortcut, for when nothing was noticed by itself. */
    async capture(): Promise<{ ok: boolean; error?: string }> {
        if (!this.host.isMeetingActive()) return { ok: false, error: 'Start a session first.' };
        const { chatArea } = this.getSettings();
        let file: string;
        try {
            file = await this.host.takePicture(chatArea);
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        this.watcher.acknowledge();
        this.lastChatAnswerAt = Date.now();
        this.controller.markAnsweredNow();
        this.host.replaceAnswer?.();
        this.host.showOverlayInactive();
        this.broadcastTrigger({ kind: chatArea ? 'chat' : 'screen', question: 'Captured', imagePath: file });
        const answer = await this.host.runWhatToAnswer(chatArea ? 'From the chat' : 'From the screen', this.withRecent(file), CAPTURED);
        return { ok: !!answer };
    }

    /** The button or shortcut for a short answer to whatever was asked last. */
    async quickAnswer(): Promise<{ ok: boolean; error?: string }> {
        if (!this.host.isMeetingActive()) return { ok: false, error: 'Start a session first.' };
        const question = this.host.getLastQuestion()?.trim();
        if (!question) return { ok: false, error: 'Nothing has been heard from the other side yet.' };
        this.controller.markAnsweredNow();
        this.host.replaceAnswer?.();
        this.host.showOverlayInactive();
        this.broadcastTrigger({ kind: 'question', question, qtype: 'Short answer' });
        const answer = await this.host.runWhatToAnswer(question, undefined, questionText(question), true);
        return { ok: !!answer };
    }

    private onSkip(skip: AutoSkip): void {
        this.practiceRec?.skipped();
        tell('autoSkip', skip);
    }

    private notify(info: { kind: AutoTrigger['kind']; question: string; imagePath?: string; qtype?: QuestionType }): void {
        if (this.getSettings().autoPopup) this.host.showOverlayInactive();
        this.broadcastTrigger(info);
    }

    private broadcastTrigger(info: { kind: AutoTrigger['kind']; question: string; imagePath?: string; qtype?: string }): void {
        const { kind, question, qtype, imagePath } = info;
        tell('autoAnswer', { kind, question, qtype, preview: imagePath && preview(imagePath) });
    }

    // ---------------------------------------------------------------- overlay

    setClickThrough(on: boolean): void {
        this.clickThrough = on;
        const win = this.host.getOverlayWindow();
        if (win && !win.isDestroyed()) {
            win.setIgnoreMouseEvents(on, { forward: true });
            win.setFocusable(!on);
        }
    }

    /** Global shortcuts that belong to live-call features. Returns true if handled. */
    handleShortcut(actionId: string): boolean {
        const s = this.getSettings();
        switch (actionId) {
            case 'overlay:more-transparent':
                this.setSetting('overlayOpacity', s.overlayOpacity - OPACITY_STEP);
                return true;
            case 'overlay:less-transparent':
                this.setSetting('overlayOpacity', s.overlayOpacity + OPACITY_STEP);
                return true;
            case 'answer:short':
                void this.quickAnswer();
                return true;
            case 'answer:capture':
                void this.capture().then(r => { if (r.error) tell('answer', { type: 'problem', text: r.error }); });
                return true;
            case 'overlay:click-through':
                this.setSetting('clickThrough', !s.clickThrough);
                return true;
            case 'auto:toggle':
                this.setSetting('autoAnswer', !s.autoAnswer);
                return true;
            default:
                return false;
        }
    }

    // ---------------------------------------------------------------- chat area

    async pickChatArea(): Promise<void> {
        const area = await pickArea('chat', this.host.isUndetectable());
        if (area) this.setSetting('chatArea', area);
    }

    // ---------------------------------------------------------------- IPC

    private registerIpc(): void {
        handle('getLiveSettings', () => this.getSettings());
        handle('setLiveSetting', (name, value) => {
            const allowed: (keyof LiveSettings)[] = ['meetingType', 'autoAnswer', 'autoPopup', 'overlayOpacity', 'clickThrough', 'chatWatch', 'chatArea'];
            // Only the picker sets an area; the screen can only remove it
            if (allowed.includes(name) && (name !== 'chatArea' || value === null)) this.setSetting(name, value as never);
            return this.getSettings();
        });
        handle('shortAnswer', () => this.quickAnswer());
        handle('captureAndAnswer', () => this.capture());
        handle('pickChatArea', () => this.pickChatArea());
        handle('practiceStart', () => this.startPractice());
        handle('practiceStop', () => this.stopPractice());
    }
}

function clampOpacity(v: number): number {
    if (!Number.isFinite(v)) return 1;
    return Math.round(Math.min(1, Math.max(MIN_OPACITY, v)) * 100) / 100;
}
