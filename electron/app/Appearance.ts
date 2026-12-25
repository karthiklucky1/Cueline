// How Eagle shows up on the computer: hidden from screen shares or not, and under which name
// and icon. Everything about the Dock, the taskbar and the tray is here, because hiding and
// renaming get in each other's way on a Mac.

import { Menu, Tray, app, nativeImage } from 'electron';
import path from 'path';
import type { Disguise } from '../api';
import { APP_NAME } from '../config/dataIdentity';
import { handle, tell } from '../ipc';
import { shortcuts } from '../shortcuts/Shortcuts';
import { appSettings } from '../storage/settings';
import type { Windows } from '../windows/Windows';

const mac = process.platform === 'darwin';
const win = process.platform === 'win32';

const NAMES: Record<Exclude<Disguise, 'none'>, { mac: string; win: string }> = {
    terminal: { mac: 'Terminal', win: 'Command Prompt' },
    settings: { mac: 'System Settings', win: 'Settings' },
    activity: { mac: 'Activity Monitor', win: 'Task Manager' },
};
/** macOS moves the focus around for this long when the Dock icon goes or comes back. */
const DOCK_MS = 500;

const asset = (...parts: string[]) => path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'assets', ...parts);

export class Appearance {
    private hidden = appSettings().get('isUndetectable') ?? false;
    private disguise: Disguise = appSettings().get('disguiseMode') ?? 'none';
    private tray: Tray | null = null;

    constructor(private readonly windows: () => Windows, private readonly takeScreenshot: () => void) {
        handle('getUndetectable', () => this.hidden);
        handle('setUndetectable', on => this.hide(!!on));
        handle('getDisguise', () => this.disguise);
        handle('setDisguise', name => {
            if (name !== 'none' && !(name in NAMES)) return;
            this.disguise = name;
            appSettings().set('disguiseMode', name);
            this.rename();
            tell('disguiseChanged', name);
        });
    }

    get isHidden(): boolean { return this.hidden; }

    /** Call once, after the windows are made. */
    start(): void {
        this.rename();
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
        if (!on) this.rename();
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

    private rename(): void {
        const names = this.disguise === 'none' ? null : NAMES[this.disguise];
        const name = names ? names[win ? 'win' : 'mac'] : APP_NAME;
        process.title = name; // Activity Monitor and Task Manager
        if (win) app.setAppUserModelId(`com.eagle.assistant.${this.disguise}`); // its own place in the taskbar
        // Setting the name brings the Dock icon back, so not while hidden
        if (!mac || !this.hidden) app.setName(name);

        const icon = nativeImage.createFromPath(names
            ? asset('fakeicon', win ? 'win' : 'mac', `${this.disguise}.png`)
            : win ? asset('icons', 'win', 'icon.ico') : asset('icon.png'));
        if (icon.isEmpty()) console.warn(`[Appearance] No icon for ${name}`);
        else if (mac) { if (!this.hidden) app.dock.setIcon(icon); }
        else this.windows().all.forEach(w => w.setIcon(icon));

        for (const window of this.windows().all) window.setTitle(name);
        this.tray?.setToolTip(name);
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
