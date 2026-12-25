import React, { useState } from 'react';
import { ClipboardPaste, Check, X } from 'lucide-react';

// "Or paste text" for the resume and job description cards: a title and the text,
// for when you don't have a file handy (e.g. a JD copied from a job site).

interface Props {
    kind: 'resume' | 'jd';
    /** Name of what's in use now (file name or the title you typed). */
    current?: string;
    onSaved: () => void | Promise<void>;
}

const COPY = {
    resume: {
        open: 'Or paste resume text',
        titlePlaceholder: 'Title, e.g. "My resume – ML roles"',
        textPlaceholder: 'Paste your resume text here…',
        saved: 'Resume saved',
    },
    jd: {
        open: 'Or paste job description',
        titlePlaceholder: 'Job title, e.g. "Senior ML Engineer @ Acme"',
        textPlaceholder: 'Paste the job description here…',
        saved: 'Job description saved',
    },
};

const PasteTextPanel: React.FC<Props> = ({ kind, current, onSaved }) => {
    const c = COPY[kind];
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [justSaved, setJustSaved] = useState(false);

    const save = async () => {
        setError('');
        setSaving(true);
        try {
            const result = await window.electronAPI?.profileAddText?.(kind, title, text);
            if (result?.success) {
                setOpen(false);
                setTitle('');
                setText('');
                setJustSaved(true);
                setTimeout(() => setJustSaved(false), 3000);
                await onSaved();
            } else {
                setError(result?.error || 'Could not save');
            }
        } catch (e: any) {
            setError(e?.message || 'Could not save');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="px-5 pb-4">
            <div className="flex items-center justify-between gap-3">
                <button
                    onClick={() => { setOpen(o => !o); setError(''); }}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-text-secondary hover:text-text-primary transition-colors"
                >
                    <ClipboardPaste size={12} /> {open ? 'Hide paste box' : c.open}
                </button>
                {justSaved ? (
                    <span className="flex items-center gap-1 text-[11px] text-green-500"><Check size={12} /> {c.saved}</span>
                ) : current ? (
                    <span className="text-[11px] text-text-tertiary truncate max-w-[55%]" title={current}>Using: {current}</span>
                ) : null}
            </div>

            {open && (
                <div className="mt-3 space-y-2">
                    <input
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        placeholder={c.titlePlaceholder}
                        maxLength={120}
                        className="w-full bg-bg-input border border-border-subtle rounded-lg px-3 py-2 text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-amber-500/50"
                    />
                    <textarea
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder={c.textPlaceholder}
                        rows={8}
                        className="w-full bg-bg-input border border-border-subtle rounded-lg px-3 py-2 text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-amber-500/50 resize-y leading-relaxed"
                    />
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-text-tertiary">{text.length.toLocaleString()} characters · stays on this computer</span>
                        <div className="flex gap-2">
                            <button
                                onClick={() => { setOpen(false); setError(''); }}
                                className="px-3 py-1.5 rounded-full text-xs font-medium text-text-secondary hover:bg-bg-input transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={save}
                                disabled={saving || text.trim().length === 0}
                                className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${saving || text.trim().length === 0 ? 'bg-bg-input text-text-tertiary cursor-not-allowed' : 'bg-amber-500 text-black hover:bg-amber-400'}`}
                            >
                                {saving ? 'Saving…' : 'Save'}
                            </button>
                        </div>
                    </div>
                    {error && (
                        <div className="px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-2 text-[11px] text-red-500 font-medium">
                            <X size={12} /> {error}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default PasteTextPanel;
