import { useEffect } from 'react';
import { X } from 'lucide-react';
import { CopyButton } from './Markdown';

/** Shows a whole text over the page: what Eagle really read from a file. */
export function TextViewer({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
    useEffect(() => {
        // First, so that Esc closes this and not the settings behind it
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);
    return (
        <div onClick={onClose} className="no-drag fixed inset-0 z-[500] flex items-center justify-center bg-black/50 p-10">
            <div role="dialog" aria-label={title} onClick={e => e.stopPropagation()} className="flex max-h-full w-full max-w-2xl flex-col rounded-xl bg-bg-main shadow-2xl">
                <header className="flex items-center gap-4 border-b border-border-muted px-5 py-3">
                    <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">{title}</h2>
                    <CopyButton text={text} />
                    <button autoFocus aria-label="Close" onClick={onClose} className="hover:text-text-primary"><X size={16} /></button>
                </header>
                <p className="select-text overflow-y-auto whitespace-pre-wrap break-words px-5 py-4 text-[13px] leading-relaxed text-text-primary">{text}</p>
            </div>
        </div>
    );
}
