// Watches the screen area you picked (the meeting chat) for new messages.
// Every second it grabs a tiny thumbnail of that area and compares it locally.
// Nothing leaves the computer until a change has settled; then it takes one
// full-resolution picture of just that area and hands it over.

import { app, desktopCapturer, screen } from 'electron';
import fs from 'fs';
import path from 'path';
import { ChangeDetector, bgraToGray } from './ChangeDetector';

export interface ChatArea {
    displayId: number;
    /** Position and size in screen points, relative to that display's top-left. */
    x: number;
    y: number;
    width: number;
    height: number;
}

const SAMPLE_EVERY_MS = 1000;
/** Screen points per pixel, the same for every area size; ChangeDetector counts on it. */
const SAMPLE_POINTS = 8;

export class ChatAreaWatcher {
    private area: ChatArea | null = null;
    private timer: NodeJS.Timeout | null = null;
    private busy = false;
    private paused = false;
    private readonly detector = new ChangeDetector();

    constructor(private readonly onNewContent: (imagePath: string) => void) { }

    setArea(area: ChatArea | null): void {
        this.area = area;
        this.detector.reset();
    }

    getArea(): ChatArea | null {
        return this.area;
    }

    isRunning(): boolean {
        return this.timer !== null;
    }

    start(): void {
        if (this.timer || !this.area) return;
        this.detector.reset();
        this.timer = setInterval(() => { void this.tick(); }, SAMPLE_EVERY_MS);
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.detector.reset();
    }

    /** Ignore changes for a moment (e.g. while you type your own reply). */
    pauseFor(ms: number): void {
        this.paused = true;
        setTimeout(() => {
            this.paused = false;
            this.detector.reset();
        }, ms);
    }

    /** Treat what's in the chat area now as already answered. */
    acknowledge(): void {
        this.detector.acceptCurrent();
    }

    /** Full-resolution picture of the chat area right now. */
    async captureNow(): Promise<string | null> {
        return this.area && captureArea(this.area, 'chat');
    }

    private async tick(): Promise<void> {
        if (this.busy || this.paused || !this.area) return;
        this.busy = true;
        try {
            const small = await grab(this.area, 0.25);
            if (!small) return;
            const sample = small.resize({ width: Math.max(1, Math.round(this.area.width / SAMPLE_POINTS)), quality: 'good' });
            const state = this.detector.feed(bgraToGray(sample.toBitmap()), Date.now());
            if (state !== 'new-content') return;

            const file = await this.captureNow();
            if (file) this.onNewContent(file);
        } catch (e) {
            console.error('[ChatAreaWatcher] Sample failed:', e);
        } finally {
            this.busy = false;
        }
    }
}

const displayOf = (area: ChatArea) => screen.getAllDisplays().find(d => d.id === area.displayId);

/** A picture of one area. `scale` is in pixels per screen point. */
async function grab(area: ChatArea, scale: number): Promise<Electron.NativeImage | null> {
    const display = displayOf(area);
    if (!display) return null;
    const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: Math.round(display.size.width * scale), height: Math.round(display.size.height * scale) },
    });
    const picture = (sources.find(s => s.display_id === String(display.id)) ?? (sources.length === 1 ? sources[0] : undefined))?.thumbnail;
    if (!picture || picture.isEmpty()) return null;

    const { width, height } = picture.getSize();
    const real = width / display.size.width; // the picture can come smaller than asked
    const x = Math.max(0, Math.round(area.x * real)), y = Math.max(0, Math.round(area.y * real));
    const box = { x, y, width: Math.min(Math.round(area.width * real), width - x), height: Math.min(Math.round(area.height * real), height - y) };
    return box.width > 0 && box.height > 0 ? picture.crop(box) : null;
}

/** Saves a sharp picture of an area and gives back the file. */
export async function captureArea(area: ChatArea, name = 'part'): Promise<string | null> {
    const picture = await grab(area, displayOf(area)?.scaleFactor ?? 2);
    return picture && saveImage(picture, name);
}

/** One picture of a whole display (the shared screen), for "look at my screen" cues. */
export async function captureDisplay(displayId?: number): Promise<string | null> {
    const display = (displayId !== undefined
        ? screen.getAllDisplays().find(d => d.id === displayId)
        : undefined) ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = {
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor),
    };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const source = sources.find(s => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) return null;
    return saveImage(source.thumbnail, 'screen');
}

function saveImage(image: Electron.NativeImage, prefix: string): string {
    const dir = path.join(app.getPath('temp'), 'eagle-chat');
    fs.mkdirSync(dir, { recursive: true });
    // Keep only the most recent captures.
    try {
        const old = fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort();
        for (const f of old.slice(0, Math.max(0, old.length - 20))) fs.rmSync(path.join(dir, f), { force: true });
    } catch { /* not important */ }
    const file = path.join(dir, `${prefix}-${Date.now()}.png`);
    fs.writeFileSync(file, image.toPNG());
    return file;
}
