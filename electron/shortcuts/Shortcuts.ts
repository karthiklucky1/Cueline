// Keeps the shortcuts, registers the ones that work everywhere, and builds the menu.

import { BrowserWindow, Menu, app, globalShortcut, ipcMain, type MenuItemConstructorOptions } from 'electron';
import path from 'path';
import { readJson, replaceFile } from '../storage/files';
import { defaultShortcuts, withSaved, type Shortcut } from './shortcutList';

export interface ShortcutActions {
    /** A shortcut that works everywhere was pressed. */
    pressed(id: string): void;
    toggle(): void;
    move(direction: 'Up' | 'Down' | 'Left' | 'Right'): void;
    /** The keys changed. */
    changed(): void;
}

class Shortcuts {
    private readonly file = path.join(app.getPath('userData'), 'keybinds.json');
    private list: Shortcut[] = withSaved(readJson(this.file));
    private actions: ShortcutActions | null = null;

    /** Connects the shortcuts to the app. Call once, after the app is ready. */
    connect(actions: ShortcutActions): void {
        this.actions = actions;
        ipcMain.handle('keybinds:get-all', () => this.list);
        ipcMain.handle('keybinds:set', (_event, id: string, keys: string) => {
            this.change(this.list.map(s => (s.id === id ? { ...s, accelerator: String(keys ?? '') } : s)));
            return true;
        });
        ipcMain.handle('keybinds:reset', () => {
            this.change(defaultShortcuts());
            return this.list;
        });
        this.register();
    }

    keysFor(id: string): string {
        return this.list.find(s => s.id === id)?.accelerator ?? '';
    }

    register(): void {
        globalShortcut.unregisterAll();
        for (const { id, accelerator, isGlobal } of this.list) {
            if (!isGlobal || !accelerator.trim()) continue;
            try {
                globalShortcut.register(accelerator, () => this.actions?.pressed(id));
                if (!globalShortcut.isRegistered(accelerator)) console.warn(`[Shortcuts] Another app already uses ${accelerator} (${id})`);
            } catch (error) {
                console.error(`[Shortcuts] ${accelerator} is not a valid shortcut (${id}):`, error);
            }
        }
        try {
            Menu.setApplicationMenu(Menu.buildFromTemplate(this.menu()));
        } catch (error) {
            console.error('[Shortcuts] The menu could not be built:', error);
        }
    }

    private change(list: Shortcut[]): void {
        this.list = list;
        try {
            replaceFile(this.file, JSON.stringify(list.map(({ id, accelerator }) => ({ id, accelerator })), null, 2));
        } catch (error) {
            console.error('[Shortcuts] Not saved:', error);
        }
        this.register();
        this.actions?.changed();
        for (const window of BrowserWindow.getAllWindows()) {
            if (!window.isDestroyed()) window.webContents.send('keybinds:update', list);
        }
    }

    private menu(): MenuItemConstructorOptions[] {
        const line: MenuItemConstructorOptions = { type: 'separator' };
        const item = (id: string, click: () => void): MenuItemConstructorOptions => {
            const shortcut = this.list.find(s => s.id === id)!;
            return { label: shortcut.label, accelerator: shortcut.accelerator || undefined, click };
        };
        const eagle: MenuItemConstructorOptions = {
            label: app.name,
            submenu: [
                { role: 'about' }, line, { role: 'services' }, line,
                // Cmd+H takes screenshots, so hiding gets other keys
                { role: 'hide', accelerator: 'Command+Option+H' },
                { role: 'hideOthers', accelerator: 'Command+Option+Shift+H' },
                { role: 'unhide' }, line, { role: 'quit' },
            ],
        };
        const view: MenuItemConstructorOptions = {
            label: 'View',
            submenu: [
                item('general:toggle-visibility', () => this.actions?.toggle()),
                line,
                ...(['Up', 'Down', 'Left', 'Right'] as const).map(way => item(`window:move-${way.toLowerCase()}`, () => this.actions?.move(way))),
                line,
                { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, line,
                { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, line,
                { role: 'togglefullscreen' },
            ],
        };
        return [...(process.platform === 'darwin' ? [eagle] : []), { role: 'editMenu' }, view, { role: 'windowMenu' }];
    }
}

let shared: Shortcuts | null = null;

export function shortcuts(): Shortcuts {
    shared ??= new Shortcuts();
    return shared;
}
