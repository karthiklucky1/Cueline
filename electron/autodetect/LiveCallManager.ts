// Live-call features for Cueline:
//   - automatic answers (spoken questions, "in the chat" / "my screen" cues, new chat messages)
//   - skipping repeated questions
//   - overlay transparency, click-through and pop-up behaviour
//   - the chat-area picker
// Settings are saved in settings.json through SettingsManager.

import { BrowserWindow, ipcMain, screen, app, nativeImage } from 'electron';
import path from 'path';
import { SettingsManager } from '../services/SettingsManager';
import { AutoAnswerController, AutoTrigger, AutoSkip, TranscriptInput } from './AutoAnswerController';
import { ChatArea, ChatAreaWatcher, captureDisplay } from './ChatAreaWatcher';
import { classifyQuestion, QuestionType } from './questionDetector';

export interface LiveSettings {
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
    runWhatToAnswer(question: string | undefined, imagePaths: string[] | undefined, hint: string | undefined): Promise<string | null>;
    getOverlayWindow(): BrowserWindow | null;
    showOverlayInactive(): void;
    setOverlayOpacity(opacity: number): void;
    broadcast(channel: string, payload: unknown): void;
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
        this.host.broadcast('cueline:live-settings', this.getSettings());
    }

    // ---------------------------------------------------------------- meeting

    onMeetingStart(): void {
        this.controller.reset();
        this.syncWatcher();
    }

    onMeetingEnd(): void {
        this.controller.reset();
        this.watcher.stop();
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
        this.notify({ kind: trigger.kind, question: trigger.question, imagePath: imagePaths?.[0], qtype });
        const hint = trigger.kind === 'question' ? questionHint(trigger.question, qtype!) : HINTS[trigger.kind];
        await this.host.runWhatToAnswer(trigger.question, imagePaths, hint);
    }

    private async onChatChanged(imagePath: string): Promise<void> {
        if (!this.host.isMeetingActive() || !this.getSettings().autoAnswer) return;
        this.lastChatAnswerAt = Date.now();
        this.notify({ kind: 'chat', question: 'New message in the chat', imagePath });
        await this.host.runWhatToAnswer('New message in the chat', [imagePath], HINTS.chat);
    }

    private onSkip(skip: AutoSkip): void {
        this.host.broadcast('cueline:auto-skip', skip);
    }

    private notify(info: { kind: AutoTrigger['kind']; question: string; imagePath?: string; qtype?: QuestionType }): void {
        if (this.getSettings().autoPopup) this.host.showOverlayInactive();
        let preview: string | undefined;
        if (info.imagePath) {
            try {
                const img = nativeImage.createFromPath(info.imagePath);
                if (!img.isEmpty()) preview = img.resize({ width: Math.min(420, img.getSize().width) }).toDataURL();
            } catch { /* preview is optional */ }
        }
        this.host.broadcast('cueline:auto-answer', { kind: info.kind, question: info.question, qtype: info.qtype, preview });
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
        ipcMain.handle('cueline:get-live-settings', () => this.getSettings());
        ipcMain.handle('cueline:set-live-setting', (_e, key: keyof LiveSettings, value: any) => {
            const allowed: (keyof LiveSettings)[] = ['autoAnswer', 'autoPopup', 'overlayOpacity', 'clickThrough', 'chatWatch', 'chatArea'];
            if (!allowed.includes(key)) return this.getSettings();
            if (key === 'chatArea' && value !== null) return this.getSettings(); // only the picker sets an area
            this.setSetting(key, value);
            return this.getSettings();
        });
        ipcMain.handle('cueline:pick-chat-area', () => { this.openAreaPicker(); return true; });
        ipcMain.on('cueline:area-picked', (_e, rect) => this.finishPick(isRect(rect) ? rect : null));
        ipcMain.on('cueline:area-cancelled', () => this.finishPick(null));
    }
}

const TYPE_GUIDE: Record<QuestionType, string> = {
    'About you': 'Answer as the candidate from the resume: current role, years of experience, and the strengths that match the job description.',
    'Behavioral': 'Tell one real story from the resume in STAR form (situation, task, action, result), with a concrete result.',
    'Situational': 'Give a clear, practical approach: first steps, then how you would follow through.',
    'Coding': 'Give the approach first, then the code, then time and space complexity.',
    'System design': 'Outline the main components, the data flow, and the key scaling and trade-off choices.',
    'Experience': 'Use specific projects, tools and numbers from the resume.',
    'Technical': 'Explain clearly and correctly, with one concrete example.',
    'General': 'Answer naturally and briefly.',
};

function questionHint(question: string, qtype: QuestionType): string {
    return `QUESTION TO ANSWER NOW (heard live; speech-to-text may have garbled a few words, so infer the most likely intended question and answer that): "${question}"
QUESTION TYPE: ${qtype}. ${TYPE_GUIDE[qtype]}`;
}

function clampOpacity(v: number): number {
    if (!Number.isFinite(v)) return 1;
    return Math.round(Math.min(1, Math.max(MIN_OPACITY, v)) * 100) / 100;
}

function isRect(r: any): r is { x: number; y: number; width: number; height: number } {
    return r && ['x', 'y', 'width', 'height'].every(k => typeof r[k] === 'number' && Number.isFinite(r[k]));
}
