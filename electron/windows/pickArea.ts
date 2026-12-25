// Lets the person drag a box around a part of the screen.

import { ipcMain, screen, type BrowserWindow } from 'electron';
import type { Point, Size } from '../api';
import type { ChatArea } from '../autodetect/ChatAreaWatcher';
import { FLOATING, alive, openPage } from './pages';

const SMALLEST = 10;

let open: BrowserWindow | null = null;

/** The area, or null when the person pressed Esc. A second call while it is open gives null too. */
export function pickArea(what: 'chat' | 'screenshot', hidden: boolean): Promise<ChatArea | null> {
    if (alive(open)) {
        open.focus();
        return Promise.resolve(null);
    }
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const window = openPage('area-picker', { ...FLOATING, ...display.bounds, movable: false, enableLargerThanScreen: true }, { for: what });
    open = window;
    window.setAlwaysOnTop(true, 'screen-saver');
    window.setContentProtection(hidden);
    if (process.platform === 'darwin') window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.once('ready-to-show', () => { window.show(); window.focus(); });

    return new Promise(resolve => {
        let area: ChatArea | null = null;
        ipcMain.handle('chatAreaPicked', (_event, box: (Point & Size) | null) => {
            if (box && [box.x, box.y, box.width, box.height].every(Number.isFinite) && box.width >= SMALLEST && box.height >= SMALLEST) {
                // The box is measured from the corner of the window, which a menu bar can push down
                const corner = window.getContentBounds();
                area = {
                    displayId: display.id,
                    x: Math.round(corner.x - display.bounds.x + box.x), y: Math.round(corner.y - display.bounds.y + box.y),
                    width: Math.round(box.width), height: Math.round(box.height),
                };
            }
            setImmediate(() => { if (alive(window)) window.close(); }); // after the page has its answer
        });
        window.on('closed', () => {
            ipcMain.removeHandler('chatAreaPicked');
            open = null;
            resolve(area);
        });
    });
}
