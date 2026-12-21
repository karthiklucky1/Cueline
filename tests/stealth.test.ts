import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCapture, Region } from '../electron/stealth/captureAnalysis';
import { detectShare, learnSignatures, parseWindowList, WindowInfo } from '../electron/stealth/shareSignals';

// A fake 400x200 BGRA screenshot: a busy background, with magenta boxes where windows show
function screenshot(visibleBoxes: Region[], magenta: [number, number, number] = [255, 0, 255]) {
    const w = 400, h = 200;
    const bmp = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        bmp[i] = (x * 7 + y * 3) % 256; bmp[i + 1] = (x * 5) % 256; bmp[i + 2] = (y * 11) % 256; bmp[i + 3] = 255;
    }
    for (const r of visibleBoxes) {
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
            const i = (y * w + x) * 4;
            bmp[i] = magenta[2]; bmp[i + 1] = magenta[1]; bmp[i + 2] = magenta[0];
        }
    }
    return { bmp, w, h };
}

const regions: Region[] = [
    { id: 'control', x: 10, y: 50, w: 80, h: 50 },
    { id: 'standard', x: 110, y: 50, w: 80, h: 50 },
    { id: 'overlay', x: 210, y: 50, w: 80, h: 50 },
];

test('hidden and visible windows are told apart', () => {
    const { bmp, w, h } = screenshot([regions[0], regions[2]]); // standard hidden, overlay visible
    const v = analyzeCapture(bmp, w, h, regions, 'control');
    assert.equal(v.controlFound, true);
    assert.equal(v.verdicts.find(x => x.id === 'standard')?.visible, false);
    assert.equal(v.verdicts.find(x => x.id === 'overlay')?.visible, true);
});

test('works when the screenshot changes the colors (Display P3 profile)', () => {
    const { bmp, w, h } = screenshot([regions[0], regions[1]], [234, 51, 247]);
    const v = analyzeCapture(bmp, w, h, regions, 'control');
    assert.equal(v.controlFound, true);
    assert.equal(v.verdicts.find(x => x.id === 'standard')?.visible, true);
    assert.equal(v.verdicts.find(x => x.id === 'overlay')?.visible, false);
});

test("no verdict when the unprotected window isn't in the picture (no permission)", () => {
    const { bmp, w, h } = screenshot([]);
    const v = analyzeCapture(bmp, w, h, regions, 'control');
    assert.equal(v.controlFound, false);
    assert.ok(v.verdicts.every(x => x.visible === null));
});

const win = (owner: string, name: string, layer = 0, pid = 100): WindowInfo => ({ owner, name, layer, pid });

test('built-in share titles are recognised, Cueline itself is ignored', () => {
    assert.equal(detectShare([win('Google Chrome', 'meet.google.com is sharing your screen.')], [], 1).sharing, true);
    assert.equal(detectShare([win('zoom.us', 'Stop Share')], [], 1).sharing, true);
    assert.equal(detectShare([win('Microsoft Teams', 'Chat | Microsoft Teams')], [], 1).sharing, false);
    assert.equal(detectShare([win('Cueline', 'Stop sharing', 0, 1)], [], 1).sharing, false, 'own pid');
});

test('learning picks up only what appears while sharing', () => {
    const before = [
        [win('Microsoft Teams', 'Meeting | Microsoft Teams'), win('Control Center', '', 25), win('Control Center', '', 25)],
        [win('Microsoft Teams', 'Meeting | Microsoft Teams'), win('Control Center', '', 25), win('Control Center', '', 25)],
    ];
    const during = [
        [...before[0], win('Microsoft Teams', 'Sharing control bar | Microsoft Teams', 3), win('Control Center', '', 25)],
        [...before[0], win('Microsoft Teams', 'Sharing control bar | Microsoft Teams', 3), win('Control Center', '', 25)],
        [...before[0], win('Microsoft Teams', 'Sharing control bar | Microsoft Teams', 3), win('Control Center', '', 25)],
    ];
    const sigs = learnSignatures(before, during, 1);
    assert.equal(sigs.length, 2);
    assert.ok(sigs.some(s => s.key === 'Control Center||25' && s.minCount === 3));
    // After learning: the meeting window alone is not a share, the toolbar is
    assert.equal(detectShare(before[0], sigs, 1).sharing, false);
    assert.equal(detectShare(during[0], sigs, 1).sharing, true);
});

test('window list lines from the helper are parsed; junk is ignored', () => {
    assert.deepEqual(parseWindowList('[["Dock","",20,55]]'), [{ owner: 'Dock', name: '', layer: 20, pid: 55 }]);
    assert.equal(parseWindowList('execution error: something'), null);
});
