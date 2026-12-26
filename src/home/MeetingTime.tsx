import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import type { Agent } from '../../electron/meeting/meetingTypes';
import { forTimeField, interviewText } from './meetingText';

const TEXTS = {
    interview: { ask: 'When is your interview?', is: 'Your interview' },
    work: { ask: 'When is your meeting?', is: 'Your meeting' },
};

function useMeetingTime(agent: Agent): string | null {
    const [at, setAt] = useState<string | null>(null);
    useEffect(() => {
        window.electronAPI.getMeetingTime(agent).then(setAt).catch(() => { });
        return window.electronAPI.onMeetingTimeChanged(news => { if (news.agent === agent) setAt(news.at); });
    }, [agent]);
    return at;
}

/** Asks when the meeting is, so the AI can read everything before it. For an interview it also offers to practice. */
export function MeetingTime({ agent, onTrain, busy }: { agent: Agent; onTrain?: () => void; busy?: boolean }) {
    const at = useMeetingTime(agent);
    const [typed, setTyped] = useState('');
    const [changing, setChanging] = useState(false);
    const [problem, setProblem] = useState('');
    const when = interviewText(at);

    const save = async (time: string | null) => {
        const r = await window.electronAPI.setMeetingTime(agent, time).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setProblem(r.success ? '' : r.error || 'Could not save the time.');
        if (r.success) setChanging(false);
    };
    const button = 'rounded-lg bg-bg-active px-3 py-1.5 text-text-primary hover:brightness-125 disabled:opacity-50';

    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-bg-card px-5 py-4 text-[13px] text-text-secondary">
            <Clock size={20} className="shrink-0 text-accent-primary" />
            {when && !changing ? <>
                <div className="min-w-0 flex-1">
                    <p className="font-medium text-text-primary">{TEXTS[agent].is}: {when}</p>
                    <p className="text-xs">{onTrain ? 'You can train before your interview.' : 'Eagle reads your documents just before it starts.'}</p>
                </div>
                {onTrain && <button onClick={onTrain} disabled={busy} className={button}>Train now</button>}
                <button onClick={() => { setTyped(forTimeField(new Date(at!))); setChanging(true); }} className="hover:text-text-primary">Change</button>
            </> : <form className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2" onSubmit={e => { e.preventDefault(); void save(new Date(typed).toISOString()); }}>
                <label htmlFor="meeting-time" className="min-w-40 flex-1">
                    <span className="font-medium text-text-primary">{TEXTS[agent].ask}</span>
                    <span className="block text-xs">Eagle reads your documents just before it, so answers start sooner.</span>
                </label>
                <input id="meeting-time" type="datetime-local" onKeyDown={e => { if (e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) e.preventDefault(); }} value={typed} onChange={e => setTyped(e.target.value)} className="rounded-lg border border-border-subtle bg-bg-input px-2 py-1.5 text-text-primary" />
                <button type="submit" disabled={!typed} className={button}>Save</button>
                {when && <button type="button" onClick={() => save(null)} className="hover:text-red-400">Remove</button>}
            </form>}
            {problem && <p role="alert" className="w-full text-xs text-red-400">{problem}</p>}
        </div>
    );
}
