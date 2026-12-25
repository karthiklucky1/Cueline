// The main process side of api.ts.

import { BrowserWindow, ipcMain } from 'electron';
import type { Calls, News } from './api';

type Answer<K extends keyof Calls> = ReturnType<Calls[K]> | Promise<ReturnType<Calls[K]>>;

/** Answers one call from the screens. An error goes back to the screen that asked. */
export function handle<K extends keyof Calls>(name: K, work: (...args: Parameters<Calls[K]>) => Answer<K>): void {
    handleFrom(name, (_window, ...args) => work(...args));
}

/** The same, for calls where it matters which window asks. */
export function handleFrom<K extends keyof Calls>(name: K, work: (window: BrowserWindow | null, ...args: Parameters<Calls[K]>) => Answer<K>): void {
    ipcMain.handle(name, async (event, ...args) => {
        try {
            return await work(BrowserWindow.fromWebContents(event.sender), ...args as Parameters<Calls[K]>);
        } catch (error) {
            console.error(`[Calls] ${name} failed:`, error);
            throw error;
        }
    });
}

/** Tells every open window. */
export function tell<K extends keyof News>(name: K, ...news: News[K] extends void ? [] : [News[K]]): void {
    for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.send(name, ...news);
    }
}
