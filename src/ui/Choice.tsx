import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export type Option = [value: string, text: string];

interface ChoiceProps { label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean }

/** A list to pick from, drawn in the page: the system draws its own in a window that screen shares can see. */
export function Choice({ label, value, options, onChange, disabled }: ChoiceProps) {
    const [open, setOpen] = useState(false);
    const [at, setAt] = useState(0);
    const box = useRef<HTMLDivElement>(null);
    const typed = useRef({ text: '', when: 0 });
    const shown = options.find(o => o[0] === value)?.[1] ?? (value || 'Choose');

    const show = () => { setAt(Math.max(0, options.findIndex(o => o[0] === value))); setOpen(true); };
    const pick = (index: number) => { setOpen(false); if (options[index] && options[index][0] !== value) onChange(options[index][0]); };

    useEffect(() => {
        if (!open) return;
        const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
        // First, so that Esc closes this and not the settings behind it
        const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); } };
        window.addEventListener('mousedown', away);
        window.addEventListener('keydown', escape, true);
        return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', escape, true); };
    }, [open]);
    useEffect(() => { if (open) box.current?.querySelector('[data-at=true]')?.scrollIntoView({ block: 'nearest' }); }, [open, at]);

    const onKey = (e: KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (step) {
            e.preventDefault();
            if (open) setAt(Math.min(options.length - 1, Math.max(0, at + step))); else show();
        } else if (open && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            pick(at);
        } else if (e.key === 'Tab') {
            setOpen(false);
        } else if (e.key.length === 1 && e.key !== ' ') {
            const now = Date.now();
            typed.current = { text: (now - typed.current.when < 800 ? typed.current.text : '') + e.key.toLowerCase(), when: now };
            const found = options.findIndex(o => o[1].toLowerCase().startsWith(typed.current.text));
            if (found >= 0) { setOpen(true); setAt(found); }
        }
    };

    return (
        <div ref={box} className="relative shrink-0" onKeyDown={onKey}>
            <button type="button" role="combobox" aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => (open ? setOpen(false) : show())}
                className="flex w-[230px] items-center gap-2 rounded-lg border border-border-muted bg-bg-input px-2.5 py-1.5 text-left text-[13px] text-text-primary disabled:opacity-50">
                <span className="min-w-0 flex-1 truncate">{shown}</span><ChevronDown size={14} className="shrink-0 text-text-tertiary" />
            </button>
            {open && (
                <ul role="listbox" aria-label={label} className="absolute right-0 top-full z-20 mt-1 max-h-60 w-[260px] overflow-y-auto rounded-lg border border-border-muted bg-bg-main p-1 shadow-xl">
                    {options.map(([v, text], i) => (
                        <li key={v} role="option" aria-selected={v === value} data-at={i === at} onMouseMove={() => { if (i !== at) setAt(i); }} onClick={() => pick(i)}
                            className={`flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-text-primary ${i === at ? 'bg-bg-active' : ''}`}>
                            <span className="min-w-0 flex-1 break-words">{text}</span>{v === value && <Check size={13} className="shrink-0 text-accent-primary" />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
