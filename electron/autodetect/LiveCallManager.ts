// Live-call features for Eagle:
//   - automatic answers (spoken questions and requirements, "in the chat" / "my screen" cues, new chat messages)
//   - skipping repeated questions
//   - overlay transparency, click-through and pop-up behaviour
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
import { MeetingWatcher } from './MeetingWatcher';
import { CAPTURED, CHAT_CUE, MEETING_NEWS, SCREEN_CUE, TASK, WHILE_SPEAKING } from './chatPrompts';
import { classifyQuestion, pointsAtScreen, QuestionType } from './questionDetector';
import { questionGuide, questionText } from '../answers/questionGuide';
import { handle, tell } from '../ipc';
import { captureDisplay } from '../windows/pictures';
import { preview } from '../windows/screenshots';

export interface LiveSettings {
    meetingType: MeetingType;
    autoAnswer: boolean;
    autoPopup: boolean;
    overlayOpacity: number;
    clickThrough: boolean;
    /** Watch the meeting window for new messages, and look at the screen when something said is about it. */
    autoCapture: boolean;
    /** The meeting app that is being watched now. Only the watcher sets it. */
    watching: string | null;
}

/** What LiveCallManager needs from the app; kept small to avoid importing main.ts. */
export interface LiveCallHost {
    isMeetingActive(): boolean;
    runWhatToAnswer(question: string | undefined, imagePaths: string[] | undefined, hint: string | undefined, short?: boolean): Promise<string | null>;
    /** For something seen or heard. Null when it asks nothing of the user. `begin` runs just before the answer appears. */
    answerIfAsked(question: string, imagePaths: string[], hint: string, heard: boolean, begin: () => void): Promise<string | null>;
    /** The last thing the other side said. */
    getLastQuestion(): string | null;
    getOverlayWindow(): BrowserWindow | null;
    showOverlayInactive(): void;
    /** Undetectable is on: Eagle's windows should stay out of screen shares. */
    isUndetectable(): boolean;
    setOverlayOpacity(opacity: number): void;
    /** A picture of the screen without Eagle's own windows. Fails with words for the person. */
    takePicture(): Promise<string>;
    /** Stop the answer that is streaming now (a newer question takes over). */
    replaceAnswer?(): void;
    /** Rates for the practice report: what the speaker device runs at, and what the speech service was told. */
    getAudioRates?(): { systemRate: number; sttRate: number };
}

export const MIN_OPACITY = 0.3;
const OPACITY_STEP = 0.1;

/** "I put it in the chat" right after an answer to that message needs no second answer. */
const JUST_ANSWERED_MS = 15_000;
/** Someone who scrolls through a long message is done by then. */
const SAME_MESSAGE_MS = 60_000;
const MOST_CHAT_PICTURES = 3;
const BLIND = 'Eagle can\'t see the meeting window. Open Settings, Check Eagle, and turn on the screen permission.';

export class LiveCallManager {
    private readonly controller: AutoAnswerController;
    private readonly watcher: MeetingWatcher;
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
        this.controller = new AutoAnswerController(t => void this.runTrigger(t), s => this.onSkip(s), {
            answersTasks: () => ['work', 'coding'].includes(this.getSettings().meetingType),
        });
        this.watcher = new MeetingWatcher({
            onNew: picture => void this.onNewInMeeting(picture),
            onApp: () => tell('liveSettings', this.getSettings()),
            onBlind: () => tell('audioProblem', { source: 'Auto capture', message: BLIND }),
        });
        const s = this.getSettings();
        this.controller.setEnabled(s.autoAnswer);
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
            autoCapture: sm.get('autoCapture') ?? true,
            watching: this.watcher?.watching ?? null,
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
                this.syncWatcher();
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
            case 'autoCapture':
                sm.set('autoCapture', Boolean(value));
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
        const shouldRun = this.host.isMeetingActive() && s.autoAnswer && s.autoCapture;
        if (shouldRun && !this.watcher.isRunning) this.watcher.start();
        if (!shouldRun && this.watcher.isRunning) this.watcher.stop();
    }

    // ---------------------------------------------------------------- triggers

    private async runTrigger({ kind, question }: AutoTrigger): Promise<void> {
        if (!this.host.isMeetingActive()) return;
        // The watcher may have seen this message already
        if (kind === 'chat' && (await this.readingChat || Date.now() - this.lastChatAnswerAt < JUST_ANSWERED_MS)) return;

        const { meetingType, autoCapture } = this.getSettings();
        if (kind === 'task') {
            const pictures = autoCapture ? await this.look(captureDisplay) : [];
            const guide = [questionText(question), TASK, pictures.length && WHILE_SPEAKING].filter(Boolean).join('\n');
            await this.host.answerIfAsked(question, pictures, guide, true, () => this.notify({ kind, question, imagePath: pictures[0] }));
            return;
        }

        // A new question replaces the answer that may still be streaming
        this.host.replaceAnswer?.();
        let pictures: string[] = [];
        let guide: string;
        let qtype: QuestionType | undefined;
        if (kind === 'question') {
            qtype = classifyQuestion(question);
            // "Why is this one red?" makes no sense without the screen. In an interview "this" is mostly the job.
            if (autoCapture && agentOf(meetingType) === 'work' && pointsAtScreen(question)) pictures = await this.look(captureDisplay);
            guide = [questionGuide(question, meetingType, qtype), pictures.length && WHILE_SPEAKING].filter(Boolean).join('\n');
        } else {
            pictures = await this.look(async () => (kind === 'chat' && await this.watcher.capture()) || captureDisplay());
            guide = [questionText(question), kind === 'chat' ? CHAT_CUE : SCREEN_CUE].join('\n');
        }
        if (kind === 'chat') {
            this.watcher.acknowledge();
            this.lastChatAnswerAt = Date.now();
        }
        this.practiceRec?.answered(qtype);
        this.notify({ kind, question, imagePath: pictures[0], qtype });
        const answer = await this.host.runWhatToAnswer(question, pictures.length ? pictures : undefined, guide);
        this.practiceRec?.answerResult(!!answer);
    }

    /** A picture for something that was said. Without one there is still an answer to the words. */
    private async look(take: () => Promise<string | null>): Promise<string[]> {
        try {
            const file = await take();
            return file ? [file] : [];
        } catch (error) {
            console.error('[LiveCall] Screen capture failed:', error);
            return [];
        }
    }

    private async onNewInMeeting(imagePath: string): Promise<void> {
        const question = 'New in the meeting window';
        let asked = false;
        const reading = this.host.answerIfAsked(question, this.withRecent(imagePath), MEETING_NEWS, false, () => {
            asked = true;
            this.lastChatAnswerAt = Date.now();
            this.notify({ kind: 'chat', question, imagePath });
        });
        this.readingChat = reading;
        await reading;
        if (this.readingChat !== reading) return; // a newer picture took over
        this.readingChat = null;
        this.watcher.judged(asked);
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
        let file: string;
        try {
            file = await this.host.takePicture();
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        this.watcher.acknowledge();
        this.lastChatAnswerAt = Date.now();
        this.controller.markAnsweredNow();
        this.host.replaceAnswer?.();
        this.host.showOverlayInactive();
        this.broadcastTrigger({ kind: 'screen', question: 'Captured', imagePath: file });
        const answer = await this.host.runWhatToAnswer('From the screen', this.withRecent(file), CAPTURED);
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

    // ---------------------------------------------------------------- IPC

    private registerIpc(): void {
        handle('getLiveSettings', () => this.getSettings());
        handle('setLiveSetting', (name, value) => {
            const allowed: (keyof LiveSettings)[] = ['meetingType', 'autoAnswer', 'autoPopup', 'overlayOpacity', 'clickThrough', 'autoCapture'];
            if (allowed.includes(name)) this.setSetting(name, value as never);
            return this.getSettings();
        });
        handle('shortAnswer', () => this.quickAnswer());
        handle('captureAndAnswer', () => this.capture());
        handle('practiceStart', () => this.startPractice());
        handle('practiceStop', () => this.stopPractice());
    }
}

function clampOpacity(v: number): number {
    if (!Number.isFinite(v)) return 1;
    return Math.round(Math.min(1, Math.max(MIN_OPACITY, v)) * 100) / 100;
}
