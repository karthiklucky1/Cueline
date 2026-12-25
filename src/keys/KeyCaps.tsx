import { useState } from 'react';
import { fromPress, isSafe, keyCaps } from './keys';

export function KeyCaps({ keys }: { keys: string }) {
    return (
        <span className="flex gap-1">
            {keyCaps(keys).map((cap, i) => (
                <kbd key={i} className="min-w-[20px] rounded border border-border-muted bg-bg-input px-1.5 py-0.5 text-center font-sans text-[10px] text-text-secondary">{cap}</kbd>
            ))}
        </span>
    );
}

/** Click it, press the new keys. Escape leaves things as they were. */
export function KeyField({ label, keys, onChange }: { label: string; keys: string; onChange: (keys: string) => Promise<boolean> }) {
    const [waiting, setWaiting] = useState(false);
    const [problem, setProblem] = useState('');

    const onKeyDown = async (e: React.KeyboardEvent) => {
        if (!waiting) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') return setWaiting(false);
        const next = fromPress(e);
        if (!next) return;
        if (!isSafe(next)) return setProblem('Add Ctrl, Alt or ⌘');
        setWaiting(false);
        setProblem((await onChange(next)) ? '' : 'Those keys are taken');
    };

    return (
        <span className="flex items-center gap-2">
            {problem && <span role="alert" className="text-[11px] text-red-400">{problem}</span>}
            <button
                aria-label={`Change keys for ${label}`}
                onClick={() => { setWaiting(true); setProblem(''); }}
                onBlur={() => setWaiting(false)}
                onKeyDown={onKeyDown}
                className={`rounded-md px-1.5 py-1 ${waiting ? 'ring-1 ring-accent-primary' : 'hover:bg-bg-item-active'}`}
            >
                {waiting ? <span className="text-xs text-accent-primary">Press the keys…</span>
                    : keys ? <KeyCaps keys={keys} /> : <span className="text-xs text-text-tertiary">Not set</span>}
            </button>
        </span>
    );
}
