// Keeps data from before the rename (Cueline -> Eagle) working.
//
// Electron names the settings folder and the macOS Keychain entry that encrypts saved
// API keys after the app's name. If that name changed, the app would start empty and
// could not read the saved keys. So the storage name stays "cueline"; people only see Eagle.
// It also keeps us out of the folder used by the unrelated Eagle image organizer.
//
// main.ts must import this before anything that calls app.getPath() or uses safeStorage.
// See docs/RENAME.md.

import { app } from 'electron';
import path from 'path';

export const APP_NAME = 'Eagle';
const STORAGE_NAME = 'cueline';

app.setPath('userData', path.join(app.getPath('appData'), STORAGE_NAME));
// Electron reads this name once, just before "ready", to pick the Keychain entry.
app.setName(STORAGE_NAME);
if (process.platform === 'darwin') {
    app.setAppLogsPath(path.join(app.getPath('home'), 'Library', 'Logs', APP_NAME));
}

/** Call once the app is ready: the Keychain entry is chosen, so menus can say Eagle. */
export function showAppName(): void {
    app.setName(APP_NAME);
}
