// A small window that opens under a button of the meeting window and closes when you click elsewhere.

import type { BrowserWindow } from 'electron';
import type { Point, Size } from '../api';
import { FLOATING, alive, openPage, place, type PageName } from './pages';

/** The click that closes the popup is often on the button that opens it. */
const REOPEN_MS = 250;

export class Popup {
    private window: BrowserWindow | null = null;
    private closedAt = 0;
    private stayUntil = 0;

    constructor(private readonly page: PageName, private readonly size: Size, private readonly onOpen: (window: BrowserWindow) => void) {}

    /** Makes the window ahead of time, so that it opens at once. */
    prepare(): BrowserWindow {
        if (alive(this.window)) return this.window;
        const window = openPage(this.page, { ...FLOATING, ...this.size });
        if (process.platform === 'darwin') window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        window.on('blur', () => { if (Date.now() > this.stayUntil) this.close(); });
        window.on('close', event => { if (window.isVisible()) { event.preventDefault(); this.close(); } });
        this.window = window;
        return window;
    }

    get current(): BrowserWindow | null { return alive(this.window) ? this.window : null; }

    toggle(at: Point): void {
        const window = this.prepare();
        if (window.isVisible()) return this.close();
        if (Date.now() - this.closedAt < REOPEN_MS) return;
        place(window, { ...window.getBounds(), x: at.x, y: at.y });
        this.onOpen(window);
        window.show();
        window.focus();
    }

    close(): void {
        if (!this.current?.isVisible()) return;
        this.current.hide();
        this.closedAt = Date.now();
    }

    /** Hiding the Dock icon takes the focus away for a moment. */
    stayOpen(ms: number): void { this.stayUntil = Date.now() + ms; }
}
