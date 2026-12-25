import { useEffect, useRef, useState } from 'react';
import { FileText, Search, Sparkles } from 'lucide-react';
import { onMac } from '../keys/keys';
import { dayName, findMeetings } from './meetingText';

interface Row { id: string; title: string; date: string; summary?: string }

/** The field in the title bar: finds meetings by name, or hands the words to the AI. */
export function MeetingSearch({ meetings, onOpen, onAsk }: { meetings: Row[]; onOpen: (id: string) => void; onAsk: (question: string) => void }) {
    const [text, setText] = useState('');
    const [open, setOpen] = useState(false);
    const [at, setAt] = useState(0);
    const input = useRef<HTMLInputElement>(null);

    const words = text.trim();
    const found = findMeetings(meetings, words).slice(0, 6);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((onMac() ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // Row 0 asks the AI, the rows after it are the meetings
    const choose = (row: number) => {
        if (!words) return;
        if (row === 0) onAsk(words);
        else onOpen(found[row - 1].id);
        setText('');
        input.current?.blur();
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        const rows = found.length + 1;
        if (e.key === 'ArrowDown') setAt(i => (i + 1) % rows);
        else if (e.key === 'ArrowUp') setAt(i => (i + rows - 1) % rows);
        else if (e.key === 'Enter') choose(at);
        else if (e.key === 'Escape') input.current?.blur();
        else return;
        e.preventDefault();
    };

    const row = (index: number) => ({
        role: 'option' as const,
        'aria-selected': at === index,
        onMouseEnter: () => setAt(index),
        // The field would lose focus on mouse down and close the list before the click
        onMouseDown: (e: React.MouseEvent) => { e.preventDefault(); choose(index); },
        className: `flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 ${at === index ? 'bg-bg-item-active text-text-primary' : ''}`,
    });

    return (
        <div className="no-drag absolute left-1/2 top-1.5 w-[min(420px,50%)] -translate-x-1/2 text-[13px]">
            <label className="flex items-center gap-2 rounded-lg bg-bg-input px-2.5 py-1 text-text-tertiary focus-within:ring-1 focus-within:ring-accent-primary">
                <Search size={13} />
                <input
                    ref={input}
                    value={text}
                    aria-label="Search or ask about your meetings"
                    placeholder="Search or ask about your meetings"
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    onChange={e => { setText(e.target.value); setAt(0); }}
                    onKeyDown={onKeyDown}
                    className="flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-tertiary"
                />
            </label>
            {open && words && (
                <div role="listbox" className="mt-1.5 rounded-lg border border-border-muted bg-bg-main p-1 text-text-secondary shadow-xl">
                    <div {...row(0)}><Sparkles size={13} className="shrink-0 text-accent-primary" /><span className="truncate">Ask: {words}</span></div>
                    {found.map((m, i) => (
                        <div key={m.id} {...row(i + 1)}>
                            <FileText size={13} className="shrink-0" />
                            <span className="flex-1 truncate">{m.title}</span>
                            <span className="text-[11px] text-text-tertiary">{dayName(m.date)}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
