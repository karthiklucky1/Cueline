// Cueline: staying out of screen shares.
//
// Windows: content protection = SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE). The window
//   is left out of every capture (Teams, Zoom, Meet, OBS) on Windows 10 2004 and newer.
// Mac: content protection = NSWindowSharingNone. Since macOS 15, apps that capture the whole
//   screen with ScreenCaptureKit (new Teams, Zoom, QuickTime) ignore it, and Apple has no
//   public replacement. So on the Mac Cueline also watches for a screen share and hides
//   itself while one is running.
//
// The built-in test shows small magenta windows with different settings, captures the screen
// the way meeting apps do, and reports which windows were left out. No guessing: it measures
// this computer and this OS version.

import { app, BrowserWindow, BrowserWindowConstructorOptions, desktopCapturer, ipcMain, nativeImage, NativeImage, screen } from 'electron';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { analyzeCapture, CaptureVerdict, Region } from './captureAnalysis';
import { detectShare, learnSignatures, parseWindowList, ShareSignature, WindowInfo } from './shareSignals';

export type StealthVariant = 'standard' | 'saver' | 'panel';

interface StealthStoreData {
    autoHideOnShare: boolean;
    signatures: ShareSignature[];
    variant: StealthVariant;
}

const STORE_FILE = () => path.join(app.getPath('userData'), 'cueline-stealth.json');

export function loadStealthStore(): StealthStoreData {
    const defaults: StealthStoreData = { autoHideOnShare: process.platform === 'darwin', signatures: [], variant: 'standard' };
    try {
        return { ...defaults, ...JSON.parse(fs.readFileSync(STORE_FILE(), 'utf8')) };
    } catch {
        return defaults;
    }
}

function saveStealthStore(data: StealthStoreData): void {
    try {
        fs.writeFileSync(STORE_FILE(), JSON.stringify(data, null, 2));
    } catch (e) {
        console.warn('[Stealth] Could not save settings:', e);
    }
}

export interface StealthHost {
    isMeetingActive(): boolean;
    isUndetectable(): boolean;
    /** Cueline windows to hide while a share is running (overlay, popups). */
    getShareWindows(): Array<BrowserWindow | null>;
    getOverlayWindow(): BrowserWindow | null;
    setOverlayLevel(level: 'floating' | 'screen-saver'): void;
    broadcast(channel: string, payload: unknown): void;
}

interface TestVariant {
    id: string;
    label: string;
    protect: boolean;
    transparent?: boolean;
    level?: 'screen-saver';
    options?: Partial<BrowserWindowConstructorOptions>;
}

interface MethodResult {
    id: string;
    label: string;
    status: 'ok' | 'no-own-windows' | 'failed';
    note?: string;
    verdict?: CaptureVerdict;
}

const MAGENTA = '#ff00ff';

// Reads the on-screen window list every 1.5 s (JavaScript for Automation, built into macOS).
// One line of JSON per sample on stderr: [[owner, name, layer, pid], ...]
const WINDOW_LIST_SCRIPT = `
ObjC.import('CoreGraphics');
function snap() {
  var arr = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || [];
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    out.push([w.kCGWindowOwnerName || '', w.kCGWindowName || '', w.kCGWindowLayer || 0, w.kCGWindowOwnerPID || 0]);
  }
  return JSON.stringify(out);
}
while (true) { console.log(snap()); delay(1.5); }
`;

function execFileP(cmd: string, args: string[], timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { timeout: timeoutMs }, (err) => (err ? reject(err) : resolve()));
    });
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export class StealthManager {
    private store = loadStealthStore();
    private watcher: ChildProcess | null = null;
    private watcherError = '';
    private lastSamples: WindowInfo[][] = [];
    private sampleListeners: Array<(s: WindowInfo[]) => void> = [];
    private sharing = false;
    private shareReason = '';
    private streak = 0;
    private hiddenForShare: BrowserWindow[] = [];
    private learnBefore: WindowInfo[][] = [];
    private testRunning = false;
    private lastTestText = '';

    constructor(private readonly host: StealthHost) {
        this.registerIpc();
    }

    get variant(): StealthVariant {
        return this.store.variant;
    }

    /** True while Cueline is hidden because a screen share is running. */
    isHiddenForShare(): boolean {
        return this.hiddenForShare.length > 0 || (this.sharing && this.store.autoHideOnShare);
    }

    onMeetingStart(): void {
        this.updateWatcher();
    }

    onMeetingEnd(): void {
        this.restoreAfterShare();
        this.sharing = false;
        this.updateWatcher();
    }

    // ------------------------------------------------------------------ share watcher (Mac)

    private wantWatcher(): boolean {
        return process.platform === 'darwin' && this.host.isMeetingActive() && this.store.autoHideOnShare;
    }

    private updateWatcher(forLearning = false): void {
        if (this.wantWatcher() || forLearning) this.startWatcher();
        else this.stopWatcher();
    }

    private startWatcher(): void {
        if (this.watcher || process.platform !== 'darwin') return;
        try {
            const child = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', WINDOW_LIST_SCRIPT], { stdio: ['ignore', 'ignore', 'pipe'] });
            this.watcher = child;
            this.watcherError = '';
            let buf = '';
            child.stderr?.on('data', (d: Buffer) => {
                buf += d.toString();
                let nl: number;
                while ((nl = buf.indexOf('\n')) >= 0) {
                    const line = buf.slice(0, nl).trim();
                    buf = buf.slice(nl + 1);
                    if (!line) continue;
                    const list = parseWindowList(line);
                    if (list) this.onSample(list);
                    else if (!this.watcherError) {
                        this.watcherError = line.slice(0, 200);
                        console.warn('[Stealth] Window watcher said:', this.watcherError);
                    }
                }
            });
            child.on('exit', (code) => {
                if (this.watcher === child) this.watcher = null;
                if (code && !this.watcherError) this.watcherError = `stopped (code ${code})`;
            });
            console.log('[Stealth] Watching for screen shares');
        } catch (e: any) {
            this.watcherError = e?.message || String(e);
            console.warn('[Stealth] Could not start the share watcher:', this.watcherError);
        }
    }

    private stopWatcher(): void {
        if (!this.watcher) return;
        try { this.watcher.kill(); } catch { /* gone */ }
        this.watcher = null;
        console.log('[Stealth] Stopped watching for screen shares');
    }

    private onSample(list: WindowInfo[]): void {
        this.lastSamples.push(list);
        if (this.lastSamples.length > 12) this.lastSamples.shift();
        for (const l of [...this.sampleListeners]) l(list);

        const d = detectShare(list, this.store.signatures, process.pid);
        // Two samples in a row before switching, so a passing window doesn't flicker Cueline
        if (d.sharing !== this.sharing) {
            this.streak++;
            if (this.streak >= 2) {
                this.streak = 0;
                this.sharing = d.sharing;
                this.shareReason = d.reason || '';
                console.log(`[Stealth] Screen share ${d.sharing ? 'started' : 'stopped'}${d.reason ? ` (${d.reason})` : ''}`);
                this.host.broadcast('cueline:share-state', { sharing: d.sharing, reason: d.reason || '' });
                if (d.sharing) this.hideForShare();
                else this.restoreAfterShare();
            }
        } else {
            this.streak = 0;
        }
    }

    private hideForShare(): void {
        if (!this.store.autoHideOnShare || !this.host.isMeetingActive()) return;
        for (const w of this.host.getShareWindows()) {
            if (w && !w.isDestroyed() && w.isVisible()) {
                w.hide();
                this.hiddenForShare.push(w);
            }
        }
    }

    private restoreAfterShare(): void {
        const windows = this.hiddenForShare;
        this.hiddenForShare = [];
        for (const w of windows) {
            if (!w.isDestroyed()) w.showInactive();
        }
    }

    private nextSamples(n: number, timeoutMs: number): Promise<WindowInfo[][]> {
        return new Promise(resolve => {
            const got: WindowInfo[][] = [];
            const done = () => {
                this.sampleListeners = this.sampleListeners.filter(l => l !== listener);
                clearTimeout(timer);
                resolve(got);
            };
            const listener = (s: WindowInfo[]) => {
                got.push(s);
                if (got.length >= n) done();
            };
            const timer = setTimeout(done, timeoutMs);
            this.sampleListeners.push(listener);
        });
    }

    /** Step 1 of learning: remember what the screen looks like before sharing. */
    async learnBegin(): Promise<{ ok: boolean; error?: string }> {
        if (process.platform !== 'darwin') return { ok: false, error: 'Only needed on a Mac.' };
        this.updateWatcher(true);
        this.learnBefore = await this.nextSamples(3, 7000);
        if (this.learnBefore.length < 2) {
            return { ok: false, error: `Cueline couldn't read the window list${this.watcherError ? ` (${this.watcherError})` : ''}.` };
        }
        return { ok: true };
    }

    /** Step 2: the share is running now; whatever appeared is the signal for this Mac. */
    async learnFinish(): Promise<{ ok: boolean; learned?: ShareSignature[]; error?: string }> {
        if (!this.learnBefore.length) return { ok: false, error: 'Click "Start learning" first.' };
        this.updateWatcher(true);
        const during = await this.nextSamples(3, 7000);
        const before = this.learnBefore;
        this.learnBefore = [];
        this.updateWatcher();
        const found = learnSignatures(before, during, process.pid);
        if (!found.length) {
            return { ok: false, error: "Nothing new appeared on screen. Make sure the share has started, then try again." };
        }
        const byKey = new Map(this.store.signatures.map(s => [s.key, s]));
        for (const s of found) byKey.set(s.key, s);
        this.store.signatures = [...byKey.values()];
        saveStealthStore(this.store);
        console.log('[Stealth] Learned share signals:', found.map(s => s.label).join('; '));
        return { ok: true, learned: found };
    }

    // ------------------------------------------------------------------ the test

    private variants(): TestVariant[] {
        const list: TestVariant[] = [
            { id: 'control', label: 'No protection (must be visible)', protect: false },
            { id: 'standard', label: 'Protection on', protect: true },
            { id: 'overlay', label: "Protection on, see-through window (like Cueline's)", protect: true, transparent: true },
        ];
        if (process.platform === 'darwin') {
            list.push({ id: 'saver', label: 'Protection on + top window level', protect: true, level: 'screen-saver' });
            list.push({ id: 'panel', label: 'Protection on + panel window', protect: true, options: { type: 'panel' } });
        }
        return list;
    }

    private async openTestWindows(variants: TestVariant[]): Promise<Array<{ v: TestVariant; win: BrowserWindow }>> {
        const display = screen.getPrimaryDisplay();
        const wa = display.workArea;
        const W = 150, H = 90, GAP = 24;
        const total = variants.length * W + (variants.length - 1) * GAP;
        let x = Math.round(wa.x + (wa.width - total) / 2);
        const y = Math.round(wa.y + 70);
        const out: Array<{ v: TestVariant; win: BrowserWindow }> = [];
        for (const v of variants) {
            const win = new BrowserWindow({
                x, y, width: W, height: H,
                frame: false,
                show: false,
                resizable: false,
                movable: false,
                focusable: false,
                skipTaskbar: true,
                hasShadow: false,
                transparent: !!v.transparent,
                backgroundColor: v.transparent ? '#00000000' : MAGENTA,
                alwaysOnTop: true,
                ...(v.options || {}),
                webPreferences: { sandbox: true, contextIsolation: true },
            });
            win.setContentProtection(v.protect);
            win.setAlwaysOnTop(true, v.level || 'floating');
            win.setIgnoreMouseEvents(true);
            await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;width:100vw;height:100vh;background:${MAGENTA}"></body></html>`));
            win.showInactive();
            out.push({ v, win });
            x += W + GAP;
        }
        return out;
    }

    private regionsFor(windows: Array<{ v: TestVariant; win: BrowserWindow }>, img: NativeImage): Region[] {
        const display = screen.getPrimaryDisplay();
        const size = img.getSize();
        const sx = size.width / display.bounds.width;
        const sy = size.height / display.bounds.height;
        return windows.map(({ v, win }) => {
            const b = win.getBounds();
            return { id: v.id, x: (b.x - display.bounds.x) * sx, y: (b.y - display.bounds.y) * sy, w: b.width * sx, h: b.height * sy };
        });
    }

    private judge(id: string, label: string, img: NativeImage | null, windows: Array<{ v: TestVariant; win: BrowserWindow }>, failNote?: string): MethodResult {
        if (!img || img.isEmpty()) return { id, label, status: 'failed', note: failNote || 'no picture came back' };
        const { width, height } = img.getSize();
        const verdict = analyzeCapture(img.toBitmap(), width, height, this.regionsFor(windows, img), 'control');
        if (!verdict.controlFound) {
            return {
                id, label, status: 'no-own-windows', verdict,
                note: process.platform === 'darwin'
                    ? "the unprotected test window wasn't in the picture. Allow Cueline under System Settings > Privacy & Security > Screen & System Audio Recording, then test again."
                    : "the unprotected test window wasn't in the picture",
            };
        }
        return { id, label, status: 'ok', verdict };
    }

    private async captureMacSystem(): Promise<{ img: NativeImage | null; note?: string }> {
        const file = path.join(os.tmpdir(), `cueline-share-test-${Date.now()}.png`);
        try {
            await execFileP('/usr/sbin/screencapture', ['-x', '-t', 'png', file], 10000);
            return { img: nativeImage.createFromPath(file) };
        } catch (e: any) {
            return { img: null, note: e?.message || String(e) };
        } finally {
            fs.promises.unlink(file).catch(() => { });
        }
    }

    private async captureWindowsGdi(): Promise<{ img: NativeImage | null; note?: string }> {
        const file = path.join(os.tmpdir(), `cueline-share-test-${Date.now()}.png`);
        const script = path.join(os.tmpdir(), `cueline-share-test-${Date.now()}.ps1`);
        fs.writeFileSync(script, [
            'Add-Type -AssemblyName System.Windows.Forms',
            'Add-Type -AssemblyName System.Drawing',
            "Add-Type -Namespace Cue -Name Dpi -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();'",
            '[void][Cue.Dpi]::SetProcessDPIAware()',
            '$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
            '$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height',
            '$g = [System.Drawing.Graphics]::FromImage($bmp)',
            '$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)',
            '$bmp.Save($args[0], [System.Drawing.Imaging.ImageFormat]::Png)',
            '$g.Dispose(); $bmp.Dispose()',
        ].join('\r\n'));
        try {
            await execFileP('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, file], 15000);
            return { img: nativeImage.createFromPath(file) };
        } catch (e: any) {
            return { img: null, note: e?.message || String(e) };
        } finally {
            fs.promises.unlink(file).catch(() => { });
            fs.promises.unlink(script).catch(() => { });
        }
    }

    private async captureChromeStyle(): Promise<{ img: NativeImage | null; note?: string }> {
        try {
            const display = screen.getPrimaryDisplay();
            const sources = await desktopCapturer.getSources({
                types: ['screen'],
                thumbnailSize: { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) },
            });
            const src = sources.find(s => s.display_id === String(display.id)) || sources[0];
            return { img: src?.thumbnail ?? null, note: src ? undefined : 'no screen found' };
        } catch (e: any) {
            return { img: null, note: e?.message || String(e) };
        }
    }

    async runTest(): Promise<{ text: string; hiddenInMeetingApps: boolean | null; applied?: string }> {
        if (this.testRunning) return { text: this.lastTestText || 'A test is already running.', hiddenInMeetingApps: null };
        this.testRunning = true;
        const variants = this.variants();
        let windows: Array<{ v: TestVariant; win: BrowserWindow }> = [];
        const methods: MethodResult[] = [];
        try {
            windows = await this.openTestWindows(variants);
            await wait(900); // let them draw

            if (process.platform === 'darwin') {
                const sys = await this.captureMacSystem();
                methods.push(this.judge('system', 'Full-screen capture like Teams, Zoom and QuickTime (ScreenCaptureKit)', sys.img, windows, sys.note));
            } else if (process.platform === 'win32') {
                const gdi = await this.captureWindowsGdi();
                methods.push(this.judge('gdi', 'Windows screen capture (GDI)', gdi.img, windows, gdi.note));
            }
            const chrome = await this.captureChromeStyle();
            methods.push(this.judge('chrome', 'Chrome-style capture (like Google Meet in Chrome)', chrome.img, windows, chrome.note));
        } catch (e: any) {
            methods.push({ id: 'error', label: 'Test', status: 'failed', note: e?.message || String(e) });
        } finally {
            for (const { win } of windows) if (!win.isDestroyed()) win.destroy();
            this.testRunning = false;
        }

        // What it means
        const main = methods[0];
        const seen = (m: MethodResult | undefined, id: string) => m?.verdict?.verdicts.find(v => v.id === id)?.visible;
        let hiddenInMeetingApps: boolean | null = null;
        let advice = '';
        let applied: string | undefined;
        if (!main || main.status !== 'ok') {
            advice = 'Could not finish the test. See the note above.';
        } else if (seen(main, 'overlay') === false) {
            hiddenInMeetingApps = true;
            advice = !this.host.isUndetectable()
                ? 'Hiding works on this computer, but Undetectable is OFF in Settings. Turn it on.'
                : process.platform === 'darwin'
                    // Seen on macOS 15.7: Apple's own capture respects the protection, but new Teams
                    // still showed Cueline in a whole-screen share. So don't promise more than we measured.
                    ? "Hidden from this test's capture. This test can't reproduce new Teams' capture exactly: to be sure, start Cueline, share your entire screen in Teams and check from another device (or make a screen recording with Cmd+Shift+5)."
                    : 'Cueline is hidden from full-screen sharing on this computer.';
        } else if (process.platform === 'darwin' && (seen(main, 'saver') === false || seen(main, 'panel') === false)) {
            hiddenInMeetingApps = true;
            const pick: StealthVariant = seen(main, 'saver') === false ? 'saver' : 'panel';
            this.store.variant = pick;
            saveStealthStore(this.store);
            this.applyVariantNow();
            applied = pick === 'saver'
                ? 'Switched Cueline to the top window level, which this Mac keeps out of captures.'
                : 'Cueline will use a panel window from the next start, which this Mac keeps out of captures. Quit and reopen Cueline.';
            advice = applied;
        } else {
            hiddenInMeetingApps = false;
            advice = process.platform === 'darwin'
                ? `On this macOS version, apps that capture the whole screen can see Cueline. Share a single window instead of the entire screen, or keep "Hide while I share my screen" on.`
                : 'Cueline was visible. Make sure Windows 10 is version 2004 or newer and Undetectable is on.';
        }

        const mark = (v: boolean | null | undefined, id: string) =>
            v === null || v === undefined ? "can't tell" : id === 'control' ? (v ? 'visible (as expected)' : 'hidden') : v ? 'VISIBLE' : 'hidden';
        const lines: string[] = [];
        lines.push(`Cueline screen-share test (${new Date().toLocaleString()})`);
        lines.push(`${process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : process.platform} ${process.getSystemVersion()} · Electron ${process.versions.electron} · Undetectable ${this.host.isUndetectable() ? 'on' : 'off'}`);
        for (const m of methods) {
            lines.push('');
            lines.push(`${m.label}:`);
            if (m.status !== 'ok') {
                lines.push(`  couldn't judge: ${m.note}`);
                continue;
            }
            lines.push(`  ${variants[0].label}: ${mark(true, 'control')}`);
            for (const v of variants.slice(1)) {
                const r = m.verdict?.verdicts.find(x => x.id === v.id);
                lines.push(`  ${v.label}: ${mark(r?.visible, v.id)}`);
            }
        }
        lines.push('');
        lines.push(`Result: ${advice}`);
        const text = lines.join('\n');
        this.lastTestText = text;
        console.log('[Stealth] Test\n' + text);
        return { text, hiddenInMeetingApps, applied };
    }

    /** Apply the window level the test picked to the overlay that is already open. */
    applyVariantNow(): void {
        if (process.platform !== 'darwin') return;
        this.host.setOverlayLevel(this.store.variant === 'saver' ? 'screen-saver' : 'floating');
    }

    // ------------------------------------------------------------------ IPC

    private registerIpc(): void {
        ipcMain.handle('cueline:stealth-get', () => ({
            platform: process.platform,
            osVersion: process.getSystemVersion(),
            autoHideOnShare: this.store.autoHideOnShare,
            signatures: this.store.signatures,
            variant: this.store.variant,
            sharing: this.sharing,
            shareReason: this.shareReason,
            watching: !!this.watcher,
            watcherError: this.watcherError,
            lastTest: this.lastTestText,
        }));
        ipcMain.handle('cueline:stealth-set', (_e, key: string, value: unknown) => {
            if (key === 'autoHideOnShare') {
                this.store.autoHideOnShare = !!value;
                saveStealthStore(this.store);
                this.updateWatcher();
                if (!value) this.restoreAfterShare();
            }
            return true;
        });
        ipcMain.handle('cueline:stealth-test', () => this.runTest());
        ipcMain.handle('cueline:share-learn-begin', () => this.learnBegin());
        ipcMain.handle('cueline:share-learn-finish', () => this.learnFinish());
        ipcMain.handle('cueline:share-forget', () => {
            this.store.signatures = [];
            saveStealthStore(this.store);
            return true;
        });
    }
}
