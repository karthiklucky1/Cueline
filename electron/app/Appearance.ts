// How Eagle shows up on the computer: hidden from screen shares or not, and its icons in the
// Dock, the taskbar and the tray. Eagle always uses its own name and icon.

import { Menu, Tray, app, nativeImage } from 'electron';
import path from 'path';
import { APP_NAME } from '../config/dataIdentity';
import { handle, tell } from '../ipc';
import { shortcuts } from '../shortcuts/Shortcuts';
import { appSettings } from '../storage/settings';
import type { Windows } from '../windows/Windows';

const mac = process.platform === 'darwin';
const win = process.platform === 'win32';

/** macOS moves the focus around for this long when the Dock icon goes or comes back. */
const DOCK_MS = 500;

const asset = (...parts: string[]) => path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'assets', ...parts);

export class Appearance {
    private hidden = appSettings().get('isUndetectable') ?? false;
    private tray: Tray | null = null;

    constructor(private readonly windows: () => Windows, private readonly takeScreenshot: () => void) {
        handle('getUndetectable', () => this.hidden);
        handle('setUndetectable', on => this.hide(!!on));
    }

    get isHidden(): boolean { return this.hidden; }

    /** Call once, after the windows are made. */
    start(): void {
        process.title = APP_NAME; // Activity Monitor and Task Manager
        if (win) app.setAppUserModelId('com.karthiklucky1.eagle'); // the installer's shortcut uses it too
        this.setIcons();
        this.showIcons();
    }

    private hide(on: boolean): void {
        if (on === this.hidden) return; // several switches show this, and each reports the change
        this.hidden = on;
        appSettings().set('isUndetectable', on);
        const windows = this.windows();
        windows.hideFromShare(on);
        windows.keepPopupsOpen(DOCK_MS);
        const focused = windows.all.find(w => w.isFocused());
        this.showIcons();
        if (!on) this.setIcons();
        focused?.focus();
        tell('undetectableChanged', on);
    }

    private showIcons(): void {
        if (mac) {
            if (this.hidden) app.dock.hide();
            else void app.dock.show();
        }
        // On Windows the tray icon is the only way back when the window is hidden
        if (mac && this.hidden) {
            this.tray?.destroy();
            this.tray = null;
        } else {
            this.makeTray();
        }
    }

    private setIcons(): void {
        if (mac) {
            // Setting an icon brings the Dock icon back, so not while hidden
            if (!this.hidden) app.dock.setIcon(asset('icon.png'));
        } else {
            const icon = asset(...(win ? ['icons', 'win', 'icon.ico'] : ['icon.png']));
            this.windows().all.forEach(w => w.setIcon(icon));
        }
    }

    // ---- Tray ----

    private makeTray(): void {
        if (this.tray) return;
        // macOS colours files whose name ends in "Template" to fit the menu bar
        const icon = nativeImage.createFromPath(asset(mac ? 'iconTemplate.png' : 'icon.png'));
        this.tray = new Tray(mac ? icon : icon.resize({ width: 16, height: 16 }));
        this.tray.setToolTip(APP_NAME);
        this.tray.on('double-click', () => this.windows().showCurrent());
        this.updateMenu();
    }

    /** Call again when the shortcuts change: the menu shows them. */
    updateMenu(): void {
        const keys = (id: string) => shortcuts().keysFor(id) || undefined;
        this.tray?.setContextMenu(Menu.buildFromTemplate([
            { label: 'Show Eagle', click: () => this.windows().showCurrent() },
            { label: 'Show or hide', accelerator: keys('general:toggle-visibility'), click: () => this.windows().toggle() },
            { type: 'separator' },
            { label: 'Take a screenshot', accelerator: keys('general:take-screenshot'), click: this.takeScreenshot },
            { type: 'separator' },
            { label: 'Quit', role: 'quit' },
        ]));
    }
}
