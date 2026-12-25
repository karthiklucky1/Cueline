// Starts Ollama (AI models on this computer) when it's needed, and stops it if we started it.

import { spawn, type ChildProcess } from 'child_process';

const ADDRESS = 'http://127.0.0.1:11434/api/tags';
const START_MS = 30_000;

let ours: ChildProcess | null = null;

async function answers(): Promise<boolean> {
    try {
        return (await fetch(ADDRESS, { signal: AbortSignal.timeout(1000) })).ok;
    } catch {
        return false;
    }
}

/** True once Ollama answers. False if it isn't installed or doesn't start in time. */
export async function ensureOllama(): Promise<boolean> {
    if (await answers()) return true;
    if (!ours) {
        const child = spawn('ollama', ['serve'], { windowsHide: true, stdio: 'ignore' });
        const gone = () => { if (ours === child) ours = null; };
        child.on('error', error => { console.warn('[Ollama] Could not be started:', error.message); gone(); });
        child.on('exit', gone);
        ours = child;
    }
    for (const end = Date.now() + START_MS; ours && Date.now() < end;) {
        await new Promise(resolve => setTimeout(resolve, 500));
        if (await answers()) return true;
    }
    return false;
}

export function stopOllama(): void {
    const child = ours;
    ours = null;
    if (!child?.pid) return;
    // On Windows, ending the server would leave its model processes running
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
    else child.kill();
}
