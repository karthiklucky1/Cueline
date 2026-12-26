// Every keyboard shortcut and its default keys. The ids are also used by the screens
// and by the saved file, so don't rename them.

export interface Shortcut {
    id: string;
    label: string;
    /** Current keys, in Electron's format. Empty means switched off. */
    accelerator: string;
    /** Works while another app has the focus. */
    isGlobal: boolean;
    defaultAccelerator: string;
}

const EVERYWHERE: [string, string, string][] = [
    ['general:toggle-visibility', 'Toggle Visibility', 'B'],
    ['general:take-screenshot', 'Take Screenshot', 'H'],
    ['general:selective-screenshot', 'Selective Screenshot', 'Shift+H'],
    ['overlay:more-transparent', 'More See-Through', 'Alt+Down'],
    ['overlay:less-transparent', 'Less See-Through', 'Alt+Up'],
    ['overlay:click-through', 'Click-Through On/Off', 'Alt+G'],
    ['auto:toggle', 'Auto-Answer On/Off', 'Alt+A'],
    ['answer:short', 'Short Answer', 'Alt+S'],
    ['answer:capture', 'Capture Chat or Screen and Answer', 'Alt+C'],
];

const INSIDE_EAGLE: [string, string, string][] = [
    ['general:process-screenshots', 'Process Screenshots', 'Enter'],
    ['general:reset-cancel', 'Reset / Cancel', 'R'],
    ['chat:whatToAnswer', 'What to Answer', '1'],
    ['chat:shorten', 'Shorten', '2'],
    ['chat:followUp', 'Follow Up', '3'],
    ['chat:recap', 'Recap', '4'],
    ['chat:answer', 'Answer / Record', '5'],
    ['chat:scrollUp', 'Scroll Up', 'Up'],
    ['chat:scrollDown', 'Scroll Down', 'Down'],
    ['window:move-up', 'Move Window Up', 'Up'],
    ['window:move-down', 'Move Window Down', 'Down'],
    ['window:move-left', 'Move Window Left', 'Left'],
    ['window:move-right', 'Move Window Right', 'Right'],
];

export function defaultShortcuts(): Shortcut[] {
    const build = (isGlobal: boolean) => ([id, label, keys]: [string, string, string]): Shortcut => {
        const accelerator = `CommandOrControl+${keys}`;
        return { id, label, accelerator, isGlobal, defaultAccelerator: accelerator };
    };
    return [...EVERYWHERE.map(build(true)), ...INSIDE_EAGLE.map(build(false))];
}

/** The defaults with the person's own keys filled in. Unknown or damaged entries are skipped. */
export function withSaved(saved: unknown): Shortcut[] {
    const own = new Map<string, string>();
    for (const entry of Array.isArray(saved) ? saved : []) {
        if (typeof entry?.id === 'string' && typeof entry.accelerator === 'string') own.set(entry.id, entry.accelerator);
    }
    return defaultShortcuts().map(s => ({ ...s, accelerator: own.get(s.id) ?? s.accelerator }));
}
