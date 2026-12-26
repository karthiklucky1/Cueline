import { useEffect, useState } from 'react';
import { ListChecks, Loader2 } from 'lucide-react';
import type { Brief as Saved, MeetingInfo } from '../../electron/storage/settings';
import { CopyButton, Markdown } from '../ui/Markdown';
import { clock, dayName } from './meetingText';

const EMPTY: MeetingInfo = { title: '', topic: '', points: '' };

/** A few words about the next work meeting, and what to say in it. Every field can stay empty. */
export function Brief() {
    const [info, setInfo] = useState(EMPTY);
    const [brief, setBrief] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const [open, setOpen] = useState(false);
    useEffect(() => {
        window.electronAPI.getMeetingInfo().then(setInfo).catch(() => { });
        window.electronAPI.getBrief().then(setBrief).catch(() => { });
    }, []);

    const keep = (next: MeetingInfo) => window.electronAPI.setMeetingInfo(next).catch(e => setProblem(String(e?.message ?? e)));
    const make = async () => {
        setBusy(true);
        setProblem('');
        const r = await window.electronAPI.makeBrief(info).catch(e => ({ success: false, error: String(e?.message ?? e), brief: undefined }));
        setBusy(false);
        if (r.brief) { setBrief(r.brief); setOpen(true); } else setProblem(r.error || 'That did not work.');
    };
    const field = (name: keyof MeetingInfo) => ({
        value: info[name],
        onChange: (e: { target: { value: string } }) => setInfo(all => ({ ...all, [name]: e.target.value })),
        onBlur: () => { void keep(info); },
        className: 'w-full rounded-lg border border-border-subtle bg-bg-input px-3 py-1.5 text-text-primary placeholder:text-text-tertiary',
    });

    return (
        <section className="mt-3 rounded-xl bg-bg-card px-5 py-4 text-[13px]">
            <form onSubmit={e => { e.preventDefault(); void make(); }}>
                <div className="flex items-center gap-4">
                    <ListChecks size={20} className="shrink-0 text-accent-primary" />
                    <p className="flex-1"><span className="font-medium text-text-primary">Your next meeting</span><span className="block text-xs">Fill in what you know. Eagle uses it with your documents, before and during the meeting.</span></p>
                    {(info.title || info.topic || info.points) && <button type="button" onClick={() => { setInfo(EMPTY); void keep(EMPTY); }} className="text-xs hover:text-text-primary">Clear</button>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                    <input aria-label="Meeting" placeholder="Meeting, e.g. Weekly call with Acme" maxLength={120} {...field('title')} />
                    <input aria-label="Topic today" placeholder="Topic today, e.g. New login page" maxLength={300} {...field('topic')} />
                    <textarea aria-label="What you want to say or not forget" placeholder="What you want to say or not forget" rows={2} maxLength={2000} {...field('points')} className={`${field('points').className} col-span-2 resize-y`} />
                </div>
                <div className="mt-2 flex items-center justify-end gap-4">
                    <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-bg-active px-3 py-1.5 text-text-primary hover:brightness-125 disabled:opacity-50">
                        {busy && <Loader2 size={13} className="animate-spin" />}{busy ? 'Reading…' : 'What should I say?'}
                    </button>
                </div>
            </form>
            {problem && <p role="alert" className="mt-2 text-xs text-red-400">{problem}</p>}
            {brief && (
                <div className="mt-3 border-t border-border-muted pt-3">
                    <div className="flex items-center gap-3 text-xs">
                        <button aria-expanded={open} onClick={() => setOpen(!open)} className="min-w-0 flex-1 truncate text-left hover:text-text-primary">{open ? 'Hide' : 'Show'} what to say{brief.title && `: ${brief.title}`} ({dayName(brief.at)}, {clock(brief.at)})</button>
                        <CopyButton text={brief.text} />
                    </div>
                    {open && <div className="mt-2 text-text-primary"><Markdown text={brief.text} /></div>}
                </div>
            )}
        </section>
    );
}
