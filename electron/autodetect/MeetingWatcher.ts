// Finds the windows of the running meeting by itself and notices when something new appears in
// them, such as a chat message. It looks at the windows, not at the screen, so it doesn't matter
// where they are, whether they move, or what lies over them.
// Small pictures are compared on this computer. Only when a change has settled is one sharp
// picture of that window handed over. See docs/CHAT_WATCHING.md.

import { desktopCapturer, systemPreferences } from 'electron';
import { captureWindow } from '../windows/pictures';
import { ChangeDetector, bgraToGray } from './ChangeDetector';
import { meetingApp } from './meetingApps';

const LOOK_MS = 1000;
/** While something is changing, to notice sooner that it is finished. */
const CHANGING_MS = 450;
/** Without a meeting window only the titles are read. */
const SEARCH_MS = 3000;
const SAMPLE_SIZE = 200;
const MOST_WINDOWS = 3;
/**
 * Pause after 0, 1, 2... pictures in a row that asked nothing. A shared screen or a video would cost a request each time.
 * Parts that keep moving wait longer, so that a video doesn't delay the chat next to it.
 */
const PAUSES_MS = [0, 0, 0, 0, 2000, 2000, 4000, 4000, 8000, 8000, 12_000];
const RESTLESS_PAUSE_MS = 10_000;

export class MeetingWatcher {
    private readonly detectors = new Map<string, ChangeDetector>();
    private timer: NodeJS.Timeout | null = null;
    /** Goes up on every start and stop, so a look that is still running knows it is over. */
    private round = 0;
    private app: string | null = null;
    private toldBlind = false;
    private nothings = 0;
    private countedAt = 0;

    constructor(private readonly parts: {
        onNew(picture: string): void;
        /** The meeting app that is being watched, or null when none is open. */
        onApp(app: string | null): void;
        /** The system doesn't let Eagle see other windows. */
        onBlind(): void;
    }) {}

    get isRunning(): boolean { return this.timer !== null; }
    get watching(): string | null { return this.app; }

    start(): void {
        if (this.timer) return;
        this.toldBlind = false;
        this.nothings = 0;
        this.next(0, ++this.round);
    }

    stop(): void {
        this.round++;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.detectors.clear();
        this.setApp(null);
    }

    /** What the windows show now has been answered. */
    acknowledge(): void { this.detectors.forEach(d => d.acceptCurrent()); }

    /** Whether the last picture asked something. */
    judged(asked: boolean): void { this.nothings = asked ? 0 : Math.min(this.nothings + 1, PAUSES_MS.length - 1); }

    /** The meeting window as it is now, or null when there is none. */
    async capture(): Promise<string | null> {
        const [id] = this.detectors.keys();
        const found = id ?? (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).find(s => meetingApp(s.name))?.id;
        return found ? captureWindow(found) : null;
    }

    private next(ms: number, round: number): void {
        this.timer = setTimeout(async () => {
            let wait = SEARCH_MS;
            try { wait = await this.look(round); } catch (error) { console.error('[MeetingWatcher]', error); }
            if (round === this.round) this.next(wait, round);
        }, ms);
    }

    /** Looks once and says how long to wait until the next time. */
    private async look(round: number): Promise<number> {
        if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
            if (!this.toldBlind) this.parts.onBlind();
            this.toldBlind = true;
            return SEARCH_MS;
        }
        const size = this.app ? SAMPLE_SIZE : 0;
        const windows = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: size, height: size } }))
            .filter(s => meetingApp(s.name)).slice(0, MOST_WINDOWS);
        if (round !== this.round) return SEARCH_MS;

        const found = !!this.app;
        this.setApp(windows.length ? meetingApp(windows[0].name) : null);
        for (const id of this.detectors.keys()) if (!windows.some(w => w.id === id)) this.detectors.delete(id);
        if (!windows.length) return SEARCH_MS;
        if (!found) return 0; // now with pictures

        let changing = false;
        let changed: string | null = null;
        for (const { id, thumbnail } of windows) {
            if (thumbnail.isEmpty()) continue; // minimised
            if (!this.detectors.has(id)) this.detectors.set(id, new ChangeDetector());
            const since = Date.now() - this.countedAt;
            const hold = changed || since < PAUSES_MS[this.nothings] ? 'all' : since < this.nothings * RESTLESS_PAUSE_MS ? 'restless' : 'none';
            const state = this.detectors.get(id)!.feed(bgraToGray(thumbnail.toBitmap()), Date.now(), thumbnail.getSize().width, hold);
            if (state === 'changing') changing = true;
            if (state === 'new-content') changed = id;
        }
        if (changed) {
            this.countedAt = Date.now();
            const picture = await captureWindow(changed);
            if (picture && round === this.round) this.parts.onNew(picture);
        }
        return changing ? CHANGING_MS : LOOK_MS;
    }

    private setApp(app: string | null): void {
        if (app === this.app) return;
        this.app = app;
        this.parts.onApp(app);
    }
}
