import { useState } from 'react';
import { Button, Problem, type Result } from './parts';

const field = 'w-full rounded-lg border border-border-subtle bg-bg-input px-3 py-2 text-[13px] text-text-primary placeholder:text-text-tertiary focus:outline-none';

/** A title and a text, for when there is no file: a chat, an email, a prompt, notes. */
export function PasteText({ hint, save, onDone }: { hint: string; save: (title: string, text: string) => Promise<Result>; onDone: (saved: boolean) => void }) {
    const [title, setTitle] = useState('');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');

    const submit = async () => {
        setBusy(true);
        const r = await save(title, text).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setBusy(false);
        if (r.success) onDone(true); else setProblem(r.error || 'Could not save.');
    };
    return (
        <form className="space-y-2 py-3" onSubmit={e => { e.preventDefault(); void submit(); }}>
            <input aria-label="Title" placeholder="Title (optional)" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} className={field} />
            <textarea autoFocus aria-label="Text" placeholder={hint} rows={7} value={text} onChange={e => setText(e.target.value)} className={`${field} resize-y`} />
            <div className="flex justify-end gap-2">
                <Button onClick={() => onDone(false)}>Cancel</Button>
                <Button main type="submit" disabled={busy || !text.trim()}>Save</Button>
            </div>
            <Problem>{problem}</Problem>
        </form>
    );
}
