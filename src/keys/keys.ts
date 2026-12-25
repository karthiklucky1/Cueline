// Keyboard shortcuts as text ("CommandOrControl+Shift+H", the format Electron uses),
// as key caps on screen, and as what the browser reports when keys are pressed.

/** The parts of a keyboard event that matter here, so tests can pass plain objects. */
export interface KeyPress {
    key: string;
    code: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
}

interface Combo { meta: boolean; ctrl: boolean; alt: boolean; shift: boolean; key: string }

// Electron's name for a key -> the name the browser gives it, where the two differ
const BROWSER_NAME: Record<string, string> = {
    up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright',
    space: ' ', esc: 'escape', return: 'enter', plus: '+',
};
const ELECTRON_NAME: Record<string, string> = {
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    ' ': 'Space', '+': 'Plus',
};
const CAPS: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→', plus: '+', return: 'Enter', escape: 'Esc' };

export const onMac = () => typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

function read(accelerator: string, mac: boolean): Combo {
    const combo: Combo = { meta: false, ctrl: false, alt: false, shift: false, key: '' };
    for (const part of accelerator.split('+').filter(Boolean)) {
        const name = part.toLowerCase();
        if (name === 'commandorcontrol' || name === 'cmdorctrl') combo[mac ? 'meta' : 'ctrl'] = true;
        else if (['command', 'cmd', 'meta', 'super'].includes(name)) combo.meta = true;
        else if (['control', 'ctrl'].includes(name)) combo.ctrl = true;
        else if (['alt', 'option'].includes(name)) combo.alt = true;
        else if (name === 'shift') combo.shift = true;
        else combo.key = name;
    }
    return combo;
}

/** Key caps to draw: ⌘ ⇧ H on a Mac, Ctrl Shift H on Windows. */
export function keyCaps(accelerator: string, mac = onMac()): string[] {
    const { meta, ctrl, alt, shift, key } = read(accelerator, mac);
    const caps: string[] = [];
    if (ctrl) caps.push(mac ? '⌃' : 'Ctrl');
    if (alt) caps.push(mac ? '⌥' : 'Alt');
    if (shift) caps.push(mac ? '⇧' : 'Shift');
    if (meta) caps.push(mac ? '⌘' : 'Win');
    if (key) caps.push(CAPS[key] ?? key[0].toUpperCase() + key.slice(1));
    return caps;
}

// With Shift or Option held, `key` is the character that comes out ("!" or "ß"),
// so letters and digits are read from the position of the key instead.
function pressedKeys(press: KeyPress): string[] {
    const place = /^(?:Key|Digit)(.)$/.exec(press.code)?.[1];
    return place ? [press.key.toLowerCase(), place.toLowerCase()] : [press.key.toLowerCase()];
}

export function isPressed(press: KeyPress, accelerator: string | undefined, mac = onMac()): boolean {
    if (!accelerator) return false;
    const want = read(accelerator, mac);
    if (!want.key) return false;
    if (press.metaKey !== want.meta || press.ctrlKey !== want.ctrl) return false;
    if (press.altKey !== want.alt || press.shiftKey !== want.shift) return false;
    return pressedKeys(press).includes(BROWSER_NAME[want.key] ?? want.key);
}

/** Turns pressed keys into a shortcut to save. Null while only Ctrl, Shift and so on are down. */
export function fromPress(press: KeyPress, mac = onMac()): string | null {
    if (['Meta', 'Control', 'Alt', 'Shift', 'Dead', 'Process'].includes(press.key)) return null;
    const parts: string[] = [];
    if (mac ? press.metaKey : press.ctrlKey) parts.push('CommandOrControl');
    if (mac && press.ctrlKey) parts.push('Control');
    if (!mac && press.metaKey) parts.push('Super');
    if (press.altKey) parts.push('Alt');
    if (press.shiftKey) parts.push('Shift');
    const place = /^(?:Key|Digit)(.)$/.exec(press.code)?.[1];
    parts.push(place ?? ELECTRON_NAME[press.key] ?? (press.key.length === 1 ? press.key.toUpperCase() : press.key));
    return parts.join('+');
}

/** A key without Ctrl, Option or ⌘ would stop that key from typing, except for F1 to F24. */
export function isSafe(accelerator: string): boolean {
    const { meta, ctrl, alt, key } = read(accelerator, true);
    return meta || ctrl || alt || /^f\d{1,2}$/.test(key);
}
