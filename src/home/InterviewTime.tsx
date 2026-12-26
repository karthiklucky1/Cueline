import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { forTimeField, interviewText } from './meetingText';

/** The saved interview time, kept up to date. */
export function useInterviewTime(): string | null {
    const [at, setAt] = useState<string | null>(null);
    useEffect(() => {
        window.electronAPI.getInterviewTime().then(setAt).catch(() => { });
        return window.electronAPI.onInterviewTimeChanged(setAt);
    }, []);
    return at;
}

/** Asks when the interview is. Answering is optional. Once it is known, offers to practice. */
export function InterviewTime({ onTrain, onLater, busy }: { onTrain: () => void; onLater?: () => void; busy?: boolean }) {
    const at = useInterviewTime();
    const [typed, setTyped] = useState('');
    const [changing, setChanging] = useState(false);
    const [problem, setProblem] = useState('');
    const when = interviewText(at);

    const save = async (time: string | null) => {
        const r = await window.electronAPI.setInterviewTime(time).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setProblem(r.success ? '' : r.error || 'Could not save the time.');
        if (r.success) setChanging(false);
    };
    const button = 'rounded-lg bg-bg-active px-3 py-1.5 text-text-primary hover:brightness-125 disabled:opacity-50';

    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-bg-card px-5 py-4 text-[13px] text-text-secondary">
            <Clock size={20} className="shrink-0 text-accent-primary" />
            {when && !changing ? <>
                <div className="min-w-0 flex-1">
                    <p className="font-medium text-text-primary">Your interview: {when}</p>
                    <p className="text-xs">You can train before your interview.</p>
                </div>
                <button onClick={onTrain} disabled={busy} className={button}>Train now</button>
                <button onClick={() => { setTyped(forTimeField(new Date(at!))); setChanging(true); }} className="hover:text-text-primary">Change</button>
            </> : <form className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2" onSubmit={e => { e.preventDefault(); void save(new Date(typed).toISOString()); }}>
                <label htmlFor="interview-time" className="min-w-40 flex-1">
                    <span className="font-medium text-text-primary">When is your interview?</span>
                    <span className="block text-xs">Optional. With a Claude model, Eagle gets ready a few minutes before.</span>
                </label>
                <input id="interview-time" type="datetime-local" value={typed} min={forTimeField(new Date())} onChange={e => setTyped(e.target.value)} className="rounded-lg border border-border-subtle bg-bg-input px-2 py-1.5 text-text-primary" />
                <button type="submit" disabled={!typed} className={button}>Save</button>
                {when && <button type="button" onClick={() => save(null)} className="hover:text-red-400">Remove</button>}
                {!when && onLater && <button type="button" onClick={onLater} className="hover:text-text-primary">Not now</button>}
            </form>}
            {problem && <p role="alert" className="w-full text-xs text-red-400">{problem}</p>}
        </div>
    );
}
