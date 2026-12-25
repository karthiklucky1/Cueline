// Opens Eagle's own pages in windows, all with the same safety settings.

import { BrowserWindow, app, screen, type BrowserWindowConstructorOptions, type Rectangle } from 'electron';
import path from 'path';

export type PageName = 'launcher' | 'overlay' | 'settings' | 'model-selector' | 'area-picker';

const dev = !app.isPackaged && process.env.NODE_ENV === 'development';
const DEV_ADDRESS = 'http://localhost:5180';
const PAGE = path.join(__dirname, '../../../dist/index.html');
const PRELOAD = path.join(__dirname, '../preload.js');
const RELOAD_AFTER_MS = 500;

/** A window on top of the others without a frame, for everything but the home window. */
export const FLOATING: BrowserWindowConstructorOptions = {
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
};

/** The window stays hidden until it is shown. */
export function openPage(name: PageName, options: BrowserWindowConstructorOptions, query: Record<string, string> = {}): BrowserWindow {
    const window = new BrowserWindow({
        ...options,
        show: false,
        webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false },
    });
    const search = { window: name, ...query };
    const loading = dev ? window.loadURL(`${DEV_ADDRESS}/?${new URLSearchParams(search)}`) : window.loadFile(PAGE, { query: search });
    loading.catch(error => console.error(`[Windows] The ${name} page did not load:`, error));

    const page = window.webContents;
    // Links open in the browser, through openLink. Nothing may replace Eagle's own page.
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.on('will-navigate', event => event.preventDefault());
    page.on('console-message', (_event, level, message, line, source) => {
        if (level === 3) console.error(`[Page ${name}] ${message} (${source}:${line})`);
    });
    // A crashed page stays black, so load it again
    page.on('render-process-gone', (_event, { reason, exitCode }) => {
        if (reason === 'clean-exit') return;
        console.error(`[Windows] The ${name} page crashed: ${reason} (${exitCode})`);
        setTimeout(() => { if (!window.isDestroyed()) page.reload(); }, RELOAD_AFTER_MS);
    });
    return window;
}

export const alive = (window: BrowserWindow | null | undefined): window is BrowserWindow => !!window && !window.isDestroyed();

/** The same rectangle, moved and if needed made smaller so that all of it is on one screen. */
export function onScreen({ x, y, width, height }: Rectangle): Rectangle {
    const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
    const w = Math.min(width, area.width), h = Math.min(height, area.height);
    const between = (value: number, low: number, high: number) => Math.round(Math.min(Math.max(value, low), high));
    return { x: between(x, area.x, area.x + area.width - w), y: between(y, area.y, area.y + area.height - h), width: Math.round(w), height: Math.round(h) };
}

/** Resizes a window that the person can't resize. */
export function place(window: BrowserWindow, bounds: Rectangle): void {
    // Linux ignores a new size for a fixed window
    if (process.platform === 'linux') window.setResizable(true);
    window.setBounds(onScreen(bounds));
    if (process.platform === 'linux') window.setResizable(false);
}
