// Takes pictures of the screen, a part of it, or one window, and saves them for the AI.

import { app, desktopCapturer, screen, type NativeImage } from 'electron';
import fs from 'fs';
import path from 'path';

export interface ScreenArea {
    displayId: number;
    /** Position and size in screen points, relative to that display's top-left. */
    x: number;
    y: number;
    width: number;
    height: number;
}

const KEEP = 20;
/** More than the AI services look at; `ai/pictures.ts` makes it smaller. */
const WINDOW_SIZE = 2400;

/** The whole screen that the mouse is on. */
export async function captureDisplay(): Promise<string | null> {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const picture = await grab(display);
    return picture && save(picture, 'screen');
}

export async function captureArea(area: ScreenArea): Promise<string | null> {
    const display = screen.getAllDisplays().find(d => d.id === area.displayId);
    const picture = display && await grab(display);
    if (!picture) return null;
    const { width, height } = picture.getSize();
    const real = width / display.size.width; // the picture can come smaller than asked
    const x = Math.max(0, Math.round(area.x * real)), y = Math.max(0, Math.round(area.y * real));
    const box = { x, y, width: Math.min(Math.round(area.width * real), width - x), height: Math.min(Math.round(area.height * real), height - y) };
    return box.width > 0 && box.height > 0 ? save(picture.crop(box), 'part') : null;
}

/** One window, also when others lie over it. `id` comes from desktopCapturer. */
export async function captureWindow(id: string): Promise<string | null> {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: WINDOW_SIZE, height: WINDOW_SIZE } });
    const picture = sources.find(s => s.id === id)?.thumbnail;
    return picture && !picture.isEmpty() ? save(picture, 'meeting') : null;
}

async function grab(display: Electron.Display): Promise<NativeImage | null> {
    const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) },
    });
    const picture = (sources.find(s => s.display_id === String(display.id)) ?? sources[0])?.thumbnail;
    return picture && !picture.isEmpty() ? picture : null;
}

function save(picture: NativeImage, name: string): string {
    const folder = path.join(app.getPath('temp'), 'eagle-pictures');
    fs.mkdirSync(folder, { recursive: true });
    const taken = (file: string) => Number(/-(\d+)\.png$/.exec(file)?.[1] ?? 0);
    const old = fs.readdirSync(folder).sort((a, b) => taken(b) - taken(a)).slice(KEEP - 1);
    for (const file of old) fs.rmSync(path.join(folder, file), { force: true });
    const file = path.join(folder, `${name}-${Date.now()}.png`);
    fs.writeFileSync(file, picture.toPNG());
    return file;
}
