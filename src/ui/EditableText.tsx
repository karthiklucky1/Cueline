import { useEffect, useState } from 'react';

interface Props { value: string; label: string; onSave: (value: string) => void; onEnter?: () => void; className?: string }

/** Text that turns into a field when clicked. Enter or clicking away saves, Escape undoes. */
export function EditableText({ value, label, onSave, onEnter, className = '' }: Props) {
    const [draft, setDraft] = useState<string | null>(value ? null : '');
    useEffect(() => { if (value) setDraft(null); }, [value]);

    if (draft === null) {
        return (
            <button aria-label={`Edit ${label}`} onClick={() => setDraft(value)} className={`block w-full cursor-text rounded px-1 text-left hover:bg-bg-item-active ${className}`}>
                {value}
            </button>
        );
    }
    const save = () => {
        if (draft !== value) onSave(draft.trim());
        setDraft(null);
    };
    return (
        <textarea
            autoFocus
            aria-label={label}
            value={draft}
            rows={Math.max(1, Math.ceil(draft.length / 90))}
            onChange={e => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={e => {
                if (e.key === 'Escape') setDraft(null);
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); onEnter?.(); }
            }}
            className={`block w-full resize-none rounded bg-bg-input px-1 outline-none ring-1 ring-accent-primary ${className}`}
        />
    );
}
