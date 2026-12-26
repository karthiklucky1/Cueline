import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Download, EyeOff, Loader2, Play, RefreshCw, Settings, Trash2 } from 'lucide-react';
import type { Meeting } from '../../electron/storage/MeetingStore';
import { KeyCaps } from '../keys/KeyCaps';
import { useKeys } from '../keys/useKeys';
import { Switch } from '../ui/Switch';
import type { SettingsPage } from '../settings/Settings';
import { AgentPicker, useAgent } from './AgentPicker';
import { AskPast } from './AskPast';
import { Brief } from './Brief';
import { exportPdf } from './exportPdf';
import { MeetingTime } from './MeetingTime';
import { Material } from './Material';
import { MeetingPage } from './MeetingPage';
import { MeetingSearch } from './MeetingSearch';
import { byDay, clock, nextEvent } from './meetingText';
import { startMeeting, startPractice, type EventToJoin } from './startMeeting';

type Row = Pick<Meeting, 'id' | 'title' | 'date' | 'duration' | 'summary'>;
type CalendarEvent = Awaited<ReturnType<Window['electronAPI']['upcomingEvents']>>[number];

// The main process gives a meeting this title until its notes are written
const BEING_WRITTEN = 'Processing...';

/** The main window: start a meeting, see what is next, open the saved ones. */
export function Home({ onSettings, ensureReady }: { onSettings: (page?: SettingsPage) => void; ensureReady: (starting: boolean) => Promise<boolean> }) {
    const [rows, setRows] = useState<Row[]>([]);
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [linked, setLinked] = useState(true);
    const [hidden, setHidden] = useState(false);
    const [open, setOpen] = useState<Meeting | null>(null);
    const [asking, setAsking] = useState('');
    const [busy, setBusy] = useState('');
    const [problem, setProblem] = useState('');
    const [agent, pickAgent] = useAgent();
    const { keysFor, pressed } = useKeys();

    const loadRows = useCallback(() => {
        window.electronAPI.recentMeetings().then(setRows).catch(e => setProblem(`Could not load your meetings. ${e?.message ?? ''}`));
    }, []);
    const loadEvents = useCallback(() => {
        window.electronAPI.upcomingEvents().then(setEvents).catch(() => setEvents([]));
        window.electronAPI.calendarConnected().then(setLinked).catch(() => { });
    }, []);

    useEffect(() => {
        const api = window.electronAPI;
        loadRows();
        api.getUndetectable().then(setHidden).catch(() => { });
        loadEvents();
        const everyMinute = setInterval(loadEvents, 60_000);
        const offRows = api.onMeetingsUpdated(loadRows);
        const offHidden = api.onUndetectableChanged(setHidden);
        return () => { clearInterval(everyMinute); offRows(); offHidden(); };
    }, [loadRows, loadEvents]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (pressed(e, 'general:toggle-visibility')) { e.preventDefault(); window.electronAPI.toggleWindow(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pressed]);

    /** Runs one action, with its button switched off, and shows what went wrong. */
    const run = async (name: string, work: () => Promise<unknown>) => {
        setBusy(name);
        setProblem('');
        try { await work(); } catch (e: any) { setProblem(e?.message || 'That did not work.'); } finally { setBusy(''); }
    };
    const start = (event?: EventToJoin) => run('start', async () => {
        if (!(await ensureReady(true))) return;
        const title = agent === 'work' && !event && (await window.electronAPI.getMeetingInfo()).title;
        await startMeeting(title ? { title } : event);
    });
    const show = (id: string) => run('open', async () => {
        const meeting = await window.electronAPI.findMeeting(id);
        if (!meeting) throw new Error('That meeting is not there any more.');
        setOpen(meeting);
    });
    const save = (id: string) => run('open', async () => { const meeting = await window.electronAPI.findMeeting(id); if (meeting) await exportPdf(meeting); });
    const remove = (row: Row) => run('open', async () => {
        if (!(await window.electronAPI.deleteMeeting(row.id))) throw new Error('Could not delete the meeting.');
        setRows(all => all.filter(r => r.id !== row.id));
    });
    const calendar = () => run('calendar', async () => {
        const r = linked ? { success: true } : await window.electronAPI.calendarConnect();
        if (!r.success) throw new Error('error' in r && r.error || 'Could not reach your calendar.');
        loadEvents();
    });

    const next = nextEvent(events);
    return (
        <div className="relative flex h-full flex-col bg-bg-main text-text-secondary">
            <header className="drag-region relative z-50 flex h-10 shrink-0 items-center justify-between bg-bg-sidebar px-2 pl-20">
                <button aria-label="Back" disabled={!open} onClick={() => { setOpen(null); loadRows(); }} className="p-1 hover:text-text-primary disabled:opacity-0"><ArrowLeft size={16} /></button>
                <MeetingSearch meetings={rows} onOpen={show} onAsk={setAsking} />
                <button aria-label="Settings" onClick={() => onSettings()} className="p-2 hover:text-text-primary"><Settings size={17} /></button>
            </header>

            {problem && <p role="alert" className="flex justify-between gap-4 bg-red-500/15 px-6 py-2 text-xs text-red-300">{problem}<button onClick={() => setProblem('')}>Close</button></p>}

            {open ? <div className="min-h-0 flex-1"><MeetingPage key={open.id} meeting={open} /></div> : (
                <div className="flex-1 overflow-y-auto">
                    <div className="mx-auto max-w-3xl px-8 py-8">
                        <AgentPicker agent={agent} onPick={picked => run('agent', () => pickAgent(picked))} />
                        <div className="flex items-center gap-4">
                            <button onClick={() => start()} disabled={busy === 'start'} className="flex items-center gap-2 rounded-xl bg-accent-primary px-6 py-3 text-base font-semibold text-black hover:brightness-110 disabled:opacity-60">
                                {busy === 'start' ? <Loader2 size={17} className="animate-spin" /> : <Play size={17} fill="currentColor" />} Start Eagle
                            </button>
                            <span className="ml-auto flex items-center gap-2 text-xs"><EyeOff size={14} /> Hide from screen share</span>
                            <Switch label="Hide from screen share" on={hidden} onChange={on => { setHidden(on); window.electronAPI.setUndetectable(on); }} />
                        </div>

                        <div className="mt-6 flex items-center gap-4 rounded-xl bg-bg-card px-5 py-4 text-[13px]">
                            <CalendarDays size={20} className="shrink-0 text-accent-primary" />
                            {next ? <>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium text-text-primary">{next.title}</p>
                                    <p className="text-xs">{clock(next.startTime)} to {clock(next.endTime)}{next.link ? ', with a meeting link' : ''}</p>
                                </div>
                                <button onClick={() => start(next)} disabled={busy === 'start'} className="rounded-lg bg-bg-active px-3 py-1.5 text-text-primary hover:brightness-125">Start for this meeting</button>
                            </> : <p className="flex-1">{linked ? 'Nothing in your calendar for the next hour.' : 'Link Google Calendar to see your next meeting here.'}</p>}
                            <button onClick={calendar} disabled={busy === 'calendar'} className="flex items-center gap-1.5 hover:text-text-primary disabled:opacity-50">
                                {linked ? <RefreshCw aria-label="Check the calendar again" size={14} className={busy === 'calendar' ? 'animate-spin' : ''} /> : 'Link calendar'}
                            </button>
                        </div>

                        {agent && <div className="mt-3"><MeetingTime key={agent} agent={agent} busy={busy === 'start'} onTrain={agent === 'interview' ? () => run('start', async () => { if (await ensureReady(true)) await startPractice(); }) : undefined} /></div>}

                        {agent === 'work' && <Brief />}
                        {agent && <Material key={agent} agent={agent} onOpen={() => onSettings(agent === 'work' ? 'work' : 'you')} />}

                        <p className="mt-3 flex items-center gap-2 px-1 text-xs text-text-tertiary"><KeyCaps keys={keysFor('general:toggle-visibility')} /> shows or hides Eagle</p>

                        {byDay(rows).map(({ day, meetings }) => (
                            <section key={day} className="mt-8">
                                <h2 className="mb-1 px-3 text-xs text-text-tertiary">{day}</h2>
                                {meetings.map(m => (
                                    <div key={m.id} className="group flex items-center rounded-lg pr-3 text-[13px] focus-within:bg-bg-card hover:bg-bg-card">
                                        <button onClick={() => show(m.id)} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-text-primary">
                                            {m.title === BEING_WRITTEN ? <span className="animate-pulse text-accent-primary">Writing the notes…</span> : m.title}
                                        </button>
                                        <span className="flex gap-3 pr-4 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                                            <button aria-label={`Save ${m.title} as PDF`} onClick={() => save(m.id)} className="hover:text-text-primary"><Download size={14} /></button>
                                            <DeleteButton name={m.title} onDelete={() => remove(m)} />
                                        </span>
                                        <span className="w-14 text-right text-xs tabular-nums text-text-tertiary">{m.duration}</span>
                                        <time className="w-20 text-right text-xs">{clock(m.date)}</time>
                                    </div>
                                ))}
                            </section>
                        ))}
                        {!rows.length && <p className="mt-10 text-center text-[13px]">Your meetings will be listed here.</p>}
                    </div>
                </div>
            )}
            {asking && <AskPast first={asking} onClose={() => setAsking('')} />}
        </div>
    );
}

/** A deleted meeting can't be brought back, so it takes a second click. */
function DeleteButton({ name, onDelete }: { name: string; onDelete: () => void }) {
    const [sure, setSure] = useState(false);
    if (sure) return <button autoFocus onBlur={() => setSure(false)} onClick={onDelete} className="text-xs text-red-400">Delete?</button>;
    return <button aria-label={`Delete ${name}`} onClick={() => setSure(true)} className="hover:text-red-400"><Trash2 size={14} /></button>;
}
