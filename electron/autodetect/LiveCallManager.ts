// Live-call features for Eagle:
//   - automatic answers (spoken questions, "in the chat" / "my screen" cues, new chat messages)
//   - skipping repeated questions
//   - overlay transparency, click-through and pop-up behaviour
//   - the chat-area picker
// Settings are saved in settings.json through SettingsManager.

import { MeetingType, toMeetingType } from '../meeting/meetingTypes';
import { BrowserWindow, ipcMain, screen, app, nativeImage } from 'electron';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import { PRACTICE_QUESTIONS } from './practiceQuestions';
import { PracticeRecorder } from './practiceReport';
import { SettingsManager } from '../services/SettingsManager';
import { AutoAnswerController, AutoTrigger, AutoSkip, TranscriptInput } from './AutoAnswerController';
import { ChatArea, ChatAreaWatcher, captureDisplay } from './ChatAreaWatcher';
import { classifyQuestion, QuestionType } from './questionDetector';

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
    /** The last thing the other side said. */
    getLastQuestion(): string | null;
    getOverlayWindow(): BrowserWindow | null;
    showOverlayInactive(): void;
    /** Undetectable is on: Eagle's windows should stay out of screen shares. */
    isUndetectable?(): boolean;
    setOverlayOpacity(opacity: number): void;
    broadcast(channel: string, payload: unknown): void;
    /** Stop the answer that is streaming now (a newer question takes over). */
    cancelAnswer?(): void;
    /** Rates for the practice report: what the speaker device runs at, and what the speech service was told. */
    getAudioRates?(): { systemRate: number; sttRate: number };
}

export const MIN_OPACITY = 0.3;
const OPACITY_STEP = 0.1;

const HINTS: Record<AutoTrigger['kind'], string | undefined> = {
    question: undefined,
    chat: 'SCREEN CONTEXT: The attached image is the meeting chat. Answer the newest question, task or code problem posted in it. If it is code, solve it.',
    screen: 'SCREEN CONTEXT: The attached image is the screen the interviewer is talking about. Answer their question about what is shown. If it is code or a problem statement, solve it.',
};

const isDev = process.env.NODE_ENV === 'development' && !app.isPackaged;
const startUrl = isDev ? 'http://localhost:5180' : `file://${path.join(__dirname, '../../../dist/index.html')}`;

export class LiveCallManager {
    private readonly controller: AutoAnswerController;
    private readonly watcher: ChatAreaWatcher;
    private clickThrough = false;
    private pickerWindow: BrowserWindow | null = null;
    private lastChatAnswerAt = 0;
    // Practice mode: the computer reads interview questions aloud
    private practiceRun = 0;
    private practiceChild: ChildProcess | null = null;
    private practiceWake: (() => void) | null = null;
    private practiceRec: PracticeRecorder | null = null;
    private lastPracticeReport = '';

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
        const sm = SettingsManager.getInstance();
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
        const sm = SettingsManager.getInstance();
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
        this.host.broadcast('eagle:live-settings', this.getSettings());
    }

    // ---------------------------------------------------------------- meeting

    onMeetingStart(): void {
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
        const run = ++this.practiceRun;
        const rec = new PracticeRecorder();
        this.practiceRec = rec;
        void (async () => {
            const total = PRACTICE_QUESTIONS.length;
            for (let i = 0; i < total; i++) {
                if (run !== this.practiceRun || !this.host.isMeetingActive()) return;
                const q = PRACTICE_QUESTIONS[i];
                rec.startQuestion(i + 1, q.text, q.expect);
                this.host.broadcast('eagle:practice', { running: true, index: i + 1, total, question: q.text, expect: q.expect });
                await this.speak(q.text);
                if (run !== this.practiceRun) return;
                rec.speechEnded();
                await this.pause(q.waitSeconds * 1000);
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
            this.host.broadcast('eagle:practice', { running: false });
            return;
        }
        const rates = this.host.getAudioRates?.() ?? { systemRate: 0, sttRate: 0 };
        const report = rec.report({ ...rates, finishedAll });
        const summary = rec.summary(rates.sttRate);
        this.lastPracticeReport = report;
        console.log('[Practice] Report\n' + report);
        try {
            fs.writeFileSync(path.join(app.getPath('logs'), 'practice-report.txt'), report + '\n');
        } catch (e) {
            console.warn('[Practice] Could not save the report:', e);
        }
        this.host.broadcast('eagle:practice', { running: false, finished: true, summary, report });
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
        // A new question replaces the answer that may still be streaming
        this.host.cancelAnswer?.();
        let imagePaths: string[] | undefined;
        try {
            if (trigger.kind === 'screen') {
                const file = await captureDisplay();
                if (file) imagePaths = [file];
            } else if (trigger.kind === 'chat') {
                // The chat watcher may have answered this message a moment ago.
                if (Date.now() - this.lastChatAnswerAt < 15000) return;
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
        const hint = trigger.kind === 'question' ? this.questionHint(trigger.question, qtype!) : HINTS[trigger.kind];
        const answer = await this.host.runWhatToAnswer(trigger.question, imagePaths, hint);
        this.practiceRec?.answerResult(!!answer);
    }

    private async onChatChanged(imagePath: string): Promise<void> {
        if (!this.host.isMeetingActive() || !this.getSettings().autoAnswer) return;
        this.lastChatAnswerAt = Date.now();
        this.notify({ kind: 'chat', question: 'New message in the chat', imagePath });
        await this.host.runWhatToAnswer('New message in the chat', [imagePath], HINTS.chat);
    }

    /** The button or shortcut for a short answer to whatever was asked last. */
    async quickAnswer(): Promise<{ ok: boolean; error?: string }> {
        if (!this.host.isMeetingActive()) return { ok: false, error: 'Start a session first.' };
        const question = this.host.getLastQuestion()?.trim();
        if (!question) return { ok: false, error: 'Nothing has been heard from the other side yet.' };
        this.controller.markAnsweredNow();
        this.host.cancelAnswer?.();
        this.host.showOverlayInactive();
        this.broadcastTrigger({ kind: 'question', question, qtype: 'Short answer' });
        const answer = await this.host.runWhatToAnswer(question, undefined, questionText(question), true);
        return { ok: !!answer };
    }

    /** The interview answer shapes only make sense in an interview. */
    private questionHint(question: string, qtype: QuestionType): string {
        const text = questionText(question);
        return this.getSettings().meetingType === 'interview' ? `${text}\nQUESTION TYPE: ${qtype}. ${TYPE_GUIDE[qtype]}` : text;
    }

    private onSkip(skip: AutoSkip): void {
        this.practiceRec?.skipped();
        this.host.broadcast('eagle:auto-skip', skip);
    }

    private notify(info: { kind: AutoTrigger['kind']; question: string; imagePath?: string; qtype?: QuestionType }): void {
        if (this.getSettings().autoPopup) this.host.showOverlayInactive();
        this.broadcastTrigger(info);
    }

    private broadcastTrigger(info: { kind: AutoTrigger['kind']; question: string; imagePath?: string; qtype?: string }): void {
        let preview: string | undefined;
        if (info.imagePath) {
            try {
                const img = nativeImage.createFromPath(info.imagePath);
                if (!img.isEmpty()) preview = img.resize({ width: Math.min(420, img.getSize().width) }).toDataURL();
            } catch { /* preview is optional */ }
        }
        this.host.broadcast('eagle:auto-answer', { kind: info.kind, question: info.question, qtype: info.qtype, preview });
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

    // ---------------------------------------------------------------- chat-area picker

    openAreaPicker(): void {
        if (this.pickerWindow && !this.pickerWindow.isDestroyed()) {
            this.pickerWindow.focus();
            return;
        }
        const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const b = display.bounds;
        const win = new BrowserWindow({
            x: b.x, y: b.y, width: b.width, height: b.height,
            frame: false,
            transparent: true,
            backgroundColor: '#00000000',
            alwaysOnTop: true,
            skipTaskbar: true,
            resizable: false,
            movable: false,
            minimizable: false,
            maximizable: false,
            fullscreenable: false,
            hasShadow: false,
            enableLargerThanScreen: true,
            show: false,
            webPreferences: {
                preload: path.join(__dirname, '..', 'preload.js'),
                contextIsolation: true,
                nodeIntegration: false,
            },
        });
        win.setAlwaysOnTop(true, 'screen-saver');
        win.setContentProtection(this.host.isUndetectable?.() ?? false);
        if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        win.loadURL(`${startUrl}?window=area-picker`).catch(e => console.error('[LiveCall] Picker failed to load:', e));
        win.once('ready-to-show', () => { win.show(); win.focus(); });
        win.on('closed', () => { if (this.pickerWindow === win) this.pickerWindow = null; });
        this.pickerWindow = win;
    }

    private finishPick(rect: { x: number; y: number; width: number; height: number } | null): void {
        const win = this.pickerWindow;
        if (!win || win.isDestroyed()) return;
        if (rect && rect.width >= 40 && rect.height >= 40) {
            // Rect is relative to the picker's content; turn it into display-relative points.
            const content = win.getContentBounds();
            const absX = content.x + rect.x;
            const absY = content.y + rect.y;
            const display = screen.getDisplayNearestPoint({ x: Math.round(absX + rect.width / 2), y: Math.round(absY + rect.height / 2) });
            this.setSetting('chatArea', {
                displayId: display.id,
                x: Math.round(absX - display.bounds.x),
                y: Math.round(absY - display.bounds.y),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
            });
        }
        win.close();
    }

    // ---------------------------------------------------------------- IPC

    private registerIpc(): void {
        ipcMain.handle('eagle:get-live-settings', () => this.getSettings());
        ipcMain.handle('eagle:set-live-setting', (_e, key: keyof LiveSettings, value: any) => {
            const allowed: (keyof LiveSettings)[] = ['meetingType', 'autoAnswer', 'autoPopup', 'overlayOpacity', 'clickThrough', 'chatWatch', 'chatArea'];
            if (!allowed.includes(key)) return this.getSettings();
            if (key === 'chatArea' && value !== null) return this.getSettings(); // only the picker sets an area
            this.setSetting(key, value);
            return this.getSettings();
        });
        ipcMain.handle('eagle:short-answer', () => this.quickAnswer());
        ipcMain.handle('eagle:pick-chat-area', () => { this.openAreaPicker(); return true; });
        ipcMain.handle('eagle:practice-start', () => this.startPractice());
        ipcMain.handle('eagle:practice-stop', () => { this.stopPractice(); return true; });
        ipcMain.handle('eagle:practice-report', () => this.lastPracticeReport);
        ipcMain.on('eagle:area-picked', (_e, rect) => this.finishPick(isRect(rect) ? rect : null));
        ipcMain.on('eagle:area-cancelled', () => this.finishPick(null));
    }
}

const TYPE_GUIDE: Record<QuestionType, string> = {
    'About you': 'Follow the "About you" shape.',
    'Behavioral': 'Follow the "Behavioral" shape with one real story from the resume.',
    'Situational': 'Follow the "Situational" shape.',
    'Coding': 'Follow the "Coding" shape: approach, code block, complexity.',
    'System design': 'Follow the "System design" shape.',
    'Experience': 'Follow the "Experience with a tool or skill" shape, using the resume.',
    'Technical': 'Follow the "Technical concept" shape.',
    'General': 'Answer naturally and briefly in the same two-paragraph format.',
};

function questionText(question: string): string {
    return `QUESTION TO ANSWER NOW (heard live; speech-to-text may have garbled a few words, so infer the most likely intended question and answer that): "${question}"`;
}

function clampOpacity(v: number): number {
    if (!Number.isFinite(v)) return 1;
    return Math.round(Math.min(1, Math.max(MIN_OPACITY, v)) * 100) / 100;
}

function isRect(r: any): r is { x: number; y: number; width: number; height: number } {
    return r && ['x', 'y', 'width', 'height'].every(k => typeof r[k] === 'number' && Number.isFinite(r[k]));
}
