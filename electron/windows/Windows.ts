// The home window, the meeting window and the two popups: which one shows, where, and how.
// See docs/APP_SHELL.md.

import { BrowserWindow, app, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { Size } from '../api';
import { handle, handleFrom } from '../ipc';
import { loadStealthStore } from '../stealth/StealthManager';
import { FLOATING, alive, onScreen, openPage, place } from './pages';
import { Popup } from './Popup';

type Level = 'floating' | 'screen-saver';

const HOME: Size = { width: 1200, height: 800 };
const MEETING_WIDTH = 600;
const STEP = 20;
/** Windows needs a moment to start hiding a window from screen shares. */
const HIDE_FROM_SHARE_MS = 60;
/** Not zero, because a window that can't be seen at all may let the mouse through. */
const ALMOST_NOTHING = 0.01;

export class Windows {
    private home: BrowserWindow | null = null;
    private overlay: BrowserWindow | null = null;
    private readonly quickSettings = new Popup('settings', { width: 230, height: 320 }, w => this.dress(w));
    private readonly modelPicker = new Popup('model-selector', { width: 140, height: 200 }, w => this.dress(w));
    private mode: 'home' | 'meeting' = 'home';
    private opacity = 1;
    /** The level that the screen share test found to work on this Mac. */
    private testedLevel: Level | null = null;
    private quitting = false;

    constructor(private hidden: boolean) {
        app.on('before-quit', () => { this.quitting = true; });
        handle('showMeetingWindow', () => this.showMeeting());
        handle('showHomeWindow', () => this.showHome());
        handle('toggleWindow', () => this.toggle());
        handle('toggleQuickSettings', at => this.quickSettings.toggle(at));
        handle('toggleModelPicker', at => this.modelPicker.toggle(at));
        handleFrom('fitWindow', (window, size) => { if (window && window !== this.home) this.fit(window, size); });
    }

    // ---- Which window shows ----

    open(): void {
        if (alive(this.home)) return;
        this.home = this.makeHome();
        this.overlay = this.makeMeeting();
        this.quickSettings.prepare();
        this.home.once('ready-to-show', () => { if (this.mode === 'home') this.showHome(); });
    }

    showHome(): void {
        this.mode = 'home';
        if (!alive(this.home)) return this.open();
        this.show(this.home, 1);
        this.hideMeeting();
    }

    showMeeting(): void {
        this.mode = 'meeting';
        if (!alive(this.overlay)) return;
        this.show(this.overlay, this.opacity);
        if (alive(this.home)) this.home.hide();
    }

    /** For a new answer: shows the meeting window but leaves the focus in the meeting app. */
    showMeetingQuietly(): void {
        if (this.mode !== 'meeting' || !alive(this.overlay) || this.overlay.isVisible()) return;
        this.dress(this.overlay);
        this.overlay.setOpacity(this.opacity);
        this.overlay.showInactive();
        this.raise();
    }

    get visible(): boolean { return !!this.current?.isVisible(); }

    showCurrent(): void {
        if (this.mode === 'meeting') this.showMeeting();
        else this.showHome();
    }

    toggle(): void {
        if (!this.visible) return this.showCurrent();
        if (this.mode === 'meeting') this.hideMeeting();
        else this.home!.hide();
    }

    move(way: 'Up' | 'Down' | 'Left' | 'Right'): void {
        const window = this.current;
        if (!window) return;
        const [x, y] = window.getPosition();
        const [dx, dy] = { Up: [0, -STEP], Down: [0, STEP], Left: [-STEP, 0], Right: [STEP, 0] }[way];
        window.setPosition(x + dx, y + dy);
    }

    /**
     * Makes Eagle see-through while `work` takes a picture. The windows stay where they are: when they were
     * hidden, the app behind them got the mouse and the focus, and could open something of its own.
     */
    async unseen<T>(work: () => Promise<T>): Promise<T> {
        if (process.platform === 'linux') return this.outOfTheWay(work); // can't be see-through there
        this.closePopups();
        const showing = [this.home, this.overlay].filter(alive).filter(w => w.isVisible());
        showing.forEach(w => w.setOpacity(ALMOST_NOTHING));
        try {
            return await work();
        } finally {
            showing.filter(alive).forEach(w => w.setOpacity(w === this.overlay ? this.opacity : 1));
        }
    }

    /** Takes Eagle off the screen while `work` runs, for picking a part of the screen. */
    async outOfTheWay<T>(work: () => Promise<T>): Promise<T> {
        const showing = [this.home, this.overlay].filter(alive).filter(w => w.isVisible());
        const focused = showing.find(w => w.isFocused());
        this.closePopups();
        showing.forEach(w => w.hide());
        try {
            return await work();
        } finally {
            for (const window of showing.filter(alive)) {
                window.showInactive();
                if (window === this.overlay) this.raise();
            }
            if (alive(focused)) focused.focus();
        }
    }

    // ---- What other parts need ----

    get meetingWindow(): BrowserWindow | null { return alive(this.overlay) ? this.overlay : null; }
    get popups(): BrowserWindow[] { return [this.quickSettings.current, this.modelPicker.current].filter(alive); }
    get all(): BrowserWindow[] { return [this.home, this.overlay, ...this.popups].filter(alive); }

    /** Hides Eagle's windows from screen shares, or shows them again. */
    hideFromShare(on: boolean): void {
        this.hidden = on;
        this.all.forEach(w => this.dress(w));
        this.raise();
    }

    keepPopupsOpen(ms: number): void {
        this.quickSettings.stayOpen(ms);
        this.modelPicker.stayOpen(ms);
    }

    closePopups(): void {
        this.quickSettings.close();
        this.modelPicker.close();
    }

    setOpacity(opacity: number): void {
        this.opacity = opacity;
        if (this.meetingWindow?.isVisible()) this.meetingWindow.setOpacity(opacity);
    }

    setLevel(level: Level): void {
        this.testedLevel = level;
        this.raise();
    }

    // ---- Inside ----

    private get current(): BrowserWindow | null {
        const window = this.mode === 'meeting' ? this.overlay : this.home;
        return alive(window) ? window : null;
    }

    private hideMeeting(): void {
        this.closePopups();
        if (alive(this.overlay)) this.overlay.hide();
    }

    private dress(window: BrowserWindow): void {
        window.setContentProtection(this.hidden);
        if (this.popups.includes(window)) window.setAlwaysOnTop(true, this.level);
    }

    private show(window: BrowserWindow, opacity: number): void {
        this.dress(window);
        if (window.webContents.isCrashed()) window.webContents.reload();
        const shield = process.platform === 'win32' && this.hidden;
        window.setOpacity(shield ? 0 : opacity);
        window.show();
        if (shield) {
            // Some versions of Windows forget the protection when a window is shown again
            window.setContentProtection(true);
            setTimeout(() => { if (alive(window)) window.setOpacity(opacity); }, HIDE_FROM_SHARE_MS);
        }
        window.focus();
        window.webContents.invalidate(); // after hours hidden, macOS can show it black
        this.raise();
    }

    /**
     * Measured on macOS 15.7: a protected window at the usual "floating" level still showed in a
     * whole-screen share of the new Teams, and one at the "screen-saver" level did not.
     */
    private get level(): Level {
        if (process.platform !== 'darwin') return 'floating';
        return this.testedLevel ?? (this.hidden || loadStealthStore().variant === 'saver' ? 'screen-saver' : 'floating');
    }

    private raise(): void {
        this.meetingWindow?.setAlwaysOnTop(true, this.level);
    }

    /** The page is drawn first and then the window follows, so the window is always as big as what it shows. */
    private fit(window: BrowserWindow, { width, height }: Size): void {
        if (!(width > 0 && height > 0)) return;
        const now = window.getBounds();
        // Growing to both sides keeps the meeting window where the eyes are
        const x = window === this.overlay ? now.x + (now.width - width) / 2 : now.x;
        place(window, { x, y: now.y, width, height });
    }

    private makeHome(): BrowserWindow {
        const area = screen.getPrimaryDisplay().workArea;
        const window = openPage('launcher', {
            ...onScreen({ x: area.x + (area.width - HOME.width) / 2, y: area.y + area.height * 0.05, ...HOME }),
            minWidth: 600, minHeight: 400,
            backgroundColor: '#000000',
            titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 },
        });
        window.on('closed', () => {
            // The other windows can't be reached without this one
            this.home = null;
            this.all.forEach(w => w.destroy());
            this.overlay = null;
            this.mode = 'home';
        });
        return window;
    }

    private makeMeeting(): BrowserWindow {
        const mac: BrowserWindowConstructorOptions = process.platform === 'darwin' && loadStealthStore().variant === 'panel' ? { type: 'panel' } : {};
        const area = screen.getPrimaryDisplay().workArea;
        const window = openPage('overlay', {
            ...FLOATING, ...mac,
            width: MEETING_WIDTH, height: 220,
            x: Math.round(area.x + (area.width - MEETING_WIDTH) / 2), y: Math.round(area.y + area.height * 0.2),
        });
        if (process.platform === 'darwin') {
            window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
            window.setHiddenInMissionControl(true);
        }
        // Cmd+W or Alt+F4 goes back home. The meeting itself goes on.
        window.on('close', event => {
            if (this.quitting || !window.isVisible()) return;
            event.preventDefault();
            this.showHome();
        });
        return window;
    }
}
