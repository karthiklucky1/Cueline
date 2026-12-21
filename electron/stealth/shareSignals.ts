// Mac: tells from the list of on-screen windows whether a screen share is running.
//
// On macOS 15 and newer, apps that capture the whole screen with ScreenCaptureKit (new
// Teams, Zoom, QuickTime) also capture Cueline, and there is no public way to stop that.
// What we can do is notice that a share started and get out of the way.
//
// Two kinds of signal:
//   1. Built-in: window titles that sharing apps commonly show ("is sharing your screen",
//      "Stop sharing", share toolbars).
//   2. Learned: the user starts a share once while Cueline watches; any window that
//      appears only while sharing becomes a signal for this Mac and this meeting app.

export interface WindowInfo {
    owner: string;
    name: string;
    layer: number;
    pid: number;
}

export interface ShareSignature {
    /** owner|name|layer */
    key: string;
    /** How many windows with this key are on screen while sharing (unnamed windows can repeat) */
    minCount: number;
    /** Human-readable description for Settings */
    label: string;
}

export const BUILTIN_SHARE_PATTERNS: RegExp[] = [
    /\bis sharing (your|the|a|this) (screen|window|tab|display)\b/i,
    /\byou('| a)re (sharing|presenting|now presenting)\b/i,
    /\bstop (sharing|presenting|share)\b/i,
    /\bshar(e|ing) (toolbar|control ?bar|controls|status ?bar|indicator)\b/i,
    /\bscreen share (toolbar|controls)\b/i,
    /\bpresenter (toolbar|controls)\b/i,
];

export function windowKey(w: WindowInfo): string {
    return `${w.owner}|${w.name}|${w.layer}`;
}

function counts(list: WindowInfo[], ownPid: number): Map<string, number> {
    const m = new Map<string, number>();
    for (const w of list) {
        if (w.pid === ownPid) continue;
        const k = windowKey(w);
        m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
}

/**
 * Windows that are there in every sample taken while sharing, more often than in any
 * sample taken before. Cueline's own windows (ownPid) are ignored.
 */
export function learnSignatures(before: WindowInfo[][], during: WindowInfo[][], ownPid: number): ShareSignature[] {
    if (!before.length || !during.length) return [];
    const beforeMax = new Map<string, number>();
    for (const s of before) {
        for (const [k, n] of counts(s, ownPid)) beforeMax.set(k, Math.max(beforeMax.get(k) || 0, n));
    }
    const duringCounts = during.map(s => counts(s, ownPid));
    const out: ShareSignature[] = [];
    for (const [k] of duringCounts[0]) {
        const minDuring = Math.min(...duringCounts.map(c => c.get(k) || 0));
        if (minDuring > (beforeMax.get(k) || 0)) {
            const [owner, name, layer] = k.split('|');
            out.push({
                key: k,
                minCount: minDuring,
                label: `${owner || 'Unknown app'}${name ? `: "${name}"` : ` (unnamed window, layer ${layer})`}`,
            });
        }
    }
    return out;
}

export function detectShare(list: WindowInfo[], learned: ShareSignature[], ownPid: number): { sharing: boolean; reason?: string } {
    for (const w of list) {
        if (w.pid === ownPid || !w.name) continue;
        if (BUILTIN_SHARE_PATTERNS.some(p => p.test(w.name))) {
            return { sharing: true, reason: `${w.owner}: "${w.name}"` };
        }
    }
    if (learned.length) {
        const c = counts(list, ownPid);
        for (const sig of learned) {
            if ((c.get(sig.key) || 0) >= sig.minCount) return { sharing: true, reason: sig.label };
        }
    }
    return { sharing: false };
}

/** Parse one line from the window-list helper: [[owner, name, layer, pid], ...] */
export function parseWindowList(line: string): WindowInfo[] | null {
    try {
        const raw = JSON.parse(line);
        if (!Array.isArray(raw)) return null;
        return raw
            .filter((r: unknown) => Array.isArray(r))
            .map((r: any[]) => ({ owner: String(r[0] ?? ''), name: String(r[1] ?? ''), layer: Number(r[2] ?? 0), pid: Number(r[3] ?? 0) }));
    } catch {
        return null;
    }
}
