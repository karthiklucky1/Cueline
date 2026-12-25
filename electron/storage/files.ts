// Reading and writing small files so that a crash halfway never leaves a broken one behind.

import fs from 'fs';

/** Writes next to the file first, then swaps it in. Only this user can read the result. */
export function replaceFile(file: string, content: string | Buffer): void {
    const draft = `${file}.new`;
    fs.writeFileSync(draft, content, { mode: 0o600 });
    fs.renameSync(draft, file);
}

/** The parsed file, or null when it isn't there. A damaged file is set aside, not overwritten. */
export function readJson(file: string): unknown {
    if (!fs.existsSync(file)) return null;
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        console.error(`[Storage] ${file} can't be read; starting without it.`, error);
        setAside(file);
        return null;
    }
}

/** Keeps a copy of a file we can't use, so a later save doesn't destroy it. */
export function setAside(file: string): void {
    try { fs.copyFileSync(file, `${file}.unreadable`); } catch { /* nothing to keep */ }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
