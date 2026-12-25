// Writes everything Eagle prints to eagle.log as well, so problems can be looked up later.
// The file stays on this computer. Mac: ~/Library/Logs/Eagle, Windows: %APPDATA%\cueline\logs.

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { inspect } from 'util';

const MOST_BYTES = 5 * 1024 * 1024;
const LONGEST_LINE = 4000;

let file: string | null = null;

function openFile(): string {
    const folder = app.getPath('logs');
    fs.mkdirSync(folder, { recursive: true });
    const log = path.join(folder, 'eagle.log');
    if (fs.existsSync(log) && fs.statSync(log).size > MOST_BYTES) fs.renameSync(log, `${log}.old`);
    return log;
}

function write(level: string, parts: unknown[]): void {
    const text = parts.map(p => (typeof p === 'string' ? p : inspect(p, { depth: 3, breakLength: Infinity }))).join(' ');
    try {
        file ??= openFile();
        fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${text.slice(0, LONGEST_LINE)}\n`);
    } catch { /* a full disk must not stop the app */ }
}

export function startLog(): void {
    for (const level of ['log', 'warn', 'error'] as const) {
        const print = console[level].bind(console);
        console[level] = (...parts: unknown[]) => {
            write(level.toUpperCase(), parts);
            print(...parts);
        };
    }
    // Started from a terminal that was closed since: printing fails, and that is fine
    process.stdout?.on('error', () => { });
    process.stderr?.on('error', () => { });
    // Keep running. In a meeting, a small thing that fails is better than a window that closes
    process.on('uncaughtException', error => write('CRASH', [error]));
    process.on('unhandledRejection', reason => write('CRASH', ['A promise failed:', reason]));
}
