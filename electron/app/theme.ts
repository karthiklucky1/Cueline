// Light, dark, or the same as the computer.

import { app, nativeTheme } from 'electron';
import path from 'path';
import type { Theme, ThemeState } from '../api';
import { handle, tell } from '../ipc';
import { isRecord, readJson, replaceFile } from '../storage/files';

const THEMES: Theme[] = ['system', 'light', 'dark'];
const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

const now = (): ThemeState => ({ mode: nativeTheme.themeSource, resolved: nativeTheme.shouldUseDarkColors ? 'dark' : 'light' });

export function startTheme(): void {
    const file = path.join(app.getPath('userData'), 'theme-config.json');
    const saved = readJson(file);
    if (isRecord(saved) && isTheme(saved.mode)) nativeTheme.themeSource = saved.mode;

    // Also comes when the computer goes from light to dark by itself
    nativeTheme.on('updated', () => tell('themeChanged', now()));
    handle('getTheme', now);
    handle('setTheme', mode => {
        if (!isTheme(mode)) return;
        nativeTheme.themeSource = mode;
        replaceFile(file, JSON.stringify({ mode }));
        tell('themeChanged', now());
    });
}
