// Decides, from a screenshot, whether each test window can be seen in it.
//
// The test puts the same magenta window on screen several times, each with a different
// hiding setting, plus one "control" window with no protection at all. The control must
// show up (otherwise the screenshot didn't capture Cueline's windows and we can't judge).
// Every other window counts as visible if its area looks like the control.
//
// Bitmaps are BGRA (what Electron's nativeImage.toBitmap() returns).

export interface Region {
    id: string;
    /** Pixel rectangle inside the screenshot */
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface RegionVerdict {
    id: string;
    /** true = visible in the capture, false = hidden, null = can't tell (control missing) */
    visible: boolean | null;
    /** Share of sampled pixels that match the control's color (0..1) */
    match: number;
}

export interface CaptureVerdict {
    controlFound: boolean;
    controlColor?: { r: number; g: number; b: number };
    verdicts: RegionVerdict[];
}

const UNIFORM_TOLERANCE = 28;
const MATCH_TOLERANCE = 34;
const VISIBLE_SHARE = 0.6;

function samples(bmp: Buffer, width: number, height: number, r: Region): Array<[number, number, number]> {
    // Use the middle 60% of the window: edges can have shadows or rounding
    const x0 = Math.max(0, Math.round(r.x + r.w * 0.2));
    const x1 = Math.min(width - 1, Math.round(r.x + r.w * 0.8));
    const y0 = Math.max(0, Math.round(r.y + r.h * 0.2));
    const y1 = Math.min(height - 1, Math.round(r.y + r.h * 0.8));
    const out: Array<[number, number, number]> = [];
    const step = Math.max(1, Math.round(Math.min(x1 - x0, y1 - y0) / 24));
    for (let y = y0; y <= y1; y += step) {
        for (let x = x0; x <= x1; x += step) {
            const i = (y * width + x) * 4;
            if (i + 2 >= bmp.length) continue;
            out.push([bmp[i + 2], bmp[i + 1], bmp[i]]); // BGRA -> RGB
        }
    }
    return out;
}

function median(values: number[]): number {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
}

function near(p: [number, number, number], c: { r: number; g: number; b: number }, tol: number): boolean {
    return Math.abs(p[0] - c.r) <= tol && Math.abs(p[1] - c.g) <= tol && Math.abs(p[2] - c.b) <= tol;
}

export function analyzeCapture(bmp: Buffer, width: number, height: number, regions: Region[], controlId: string): CaptureVerdict {
    const control = regions.find(r => r.id === controlId);
    const unknown = (): CaptureVerdict => ({
        controlFound: false,
        verdicts: regions.filter(r => r.id !== controlId).map((r): RegionVerdict => ({ id: r.id, visible: null, match: 0 })),
    });
    if (!control) return unknown();

    const cs = samples(bmp, width, height, control);
    if (cs.length < 10) return unknown();
    const color = { r: median(cs.map(p => p[0])), g: median(cs.map(p => p[1])), b: median(cs.map(p => p[2])) };
    const uniform = cs.filter(p => near(p, color, UNIFORM_TOLERANCE)).length / cs.length;
    // Magenta in any color profile: lots of red and blue, little green
    const looksMagenta = color.r > 150 && color.b > 150 && color.g < 120;
    if (uniform < 0.85 || !looksMagenta) return unknown();

    const verdicts = regions
        .filter(r => r.id !== controlId)
        .map(r => {
            const s = samples(bmp, width, height, r);
            const match = s.length ? s.filter(p => near(p, color, MATCH_TOLERANCE)).length / s.length : 0;
            return { id: r.id, visible: match >= VISIBLE_SHARE, match: Math.round(match * 100) / 100 };
        });
    return { controlFound: true, controlColor: color, verdicts };
}
