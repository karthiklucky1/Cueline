// Looks for a newer Eagle on GitHub. Nothing is downloaded or installed until the person says so.

import { app, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { UPDATE_REPO_NAME, UPDATE_REPO_OWNER, isUpdateRepoConfigured } from '../config/project';
import { handle, tell } from '../ipc';
import { releaseNotes, type NotesSection } from './releaseNotes';

const FIRST_CHECK_MS = 10_000;

async function notesOf(version: string): Promise<NotesSection[]> {
    try {
        const reply = await fetch(`https://api.github.com/repos/${UPDATE_REPO_OWNER}/${UPDATE_REPO_NAME}/releases/tags/v${version.replace(/^v/, '')}`, { signal: AbortSignal.timeout(10_000) });
        if (!reply.ok) throw new Error(`GitHub answered with ${reply.status}`);
        return releaseNotes(((await reply.json()) as { body?: string }).body ?? '');
    } catch (error) {
        console.warn('[Updates] No release notes:', error);
        return [];
    }
}

export function startUpdates(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.logger = console;
    let files: string[] = [];

    autoUpdater.on('checking-for-update', () => tell('update', { state: 'checking' }));
    autoUpdater.on('update-not-available', () => tell('update', { state: 'none' }));
    autoUpdater.on('update-available', async ({ version }) => tell('update', { state: 'found', version, notes: await notesOf(version) }));
    autoUpdater.on('download-progress', ({ percent }) => tell('update', { state: 'downloading', percent }));
    autoUpdater.on('update-downloaded', ({ version }) => tell('update', { state: 'ready', version }));
    autoUpdater.on('error', () => tell('update', { state: 'failed' })); // the logger has the reason

    const check = async () => {
        if (!app.isPackaged || !isUpdateRepoConfigured()) return tell('update', { state: 'none' });
        // A failed check comes in through 'error' too
        await autoUpdater.checkForUpdates().catch(() => { });
    };
    handle('checkForUpdates', check);
    handle('downloadUpdate', async () => { files = await autoUpdater.downloadUpdate(); });
    handle('installUpdate', () => {
        if (process.platform === 'darwin' && files[0]) {
            // macOS only lets signed apps replace themselves, so the person opens the new one
            shell.showItemInFolder(files[0]);
            setTimeout(() => app.quit(), 1000);
        } else {
            setImmediate(() => autoUpdater.quitAndInstall(false, true));
        }
    });
    setTimeout(check, FIRST_CHECK_MS);
}
