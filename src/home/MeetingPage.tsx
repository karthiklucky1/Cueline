import { useState } from 'react';
import { MessageCircleQuestion, Plus } from 'lucide-react';
import type { Meeting, Notes } from '../../electron/storage/MeetingStore';
import { EditableText } from '../ui/EditableText';
import { CopyButton, Markdown } from '../ui/Markdown';
import { AskPast } from './AskPast';
import { answerOf, asText, clock, dayName, spoken, whoSaid, type Tab } from './meetingText';

const TABS: [Tab, string][] = [['notes', 'Notes'], ['transcript', 'Transcript'], ['answers', 'Answers']];
type ListName = 'keyPoints' | 'actionItems';

export function MeetingPage({ meeting: opened }: { meeting: Meeting }) {
    const [meeting, setMeeting] = useState(opened);
    const [tab, setTab] = useState<Tab>('notes');
    const [question, setQuestion] = useState('');
    const [asking, setAsking] = useState('');
    const notes: Notes = meeting.detailedSummary ?? { keyPoints: [], actionItems: [] };

    const rename = (title: string) => {
        if (!title) return;
        setMeeting({ ...meeting, title });
        window.electronAPI.updateMeetingTitle(meeting.id, title);
    };
    const saveNotes = (change: Partial<Notes>) => {
        setMeeting({ ...meeting, detailedSummary: { ...notes, ...change } });
        window.electronAPI.updateMeetingSummary(meeting.id, change);
    };

    const list = (name: ListName, fallback: string) => {
        const items = notes[name] ?? [];
        const heading = `${name}Title` as const;
        // An emptied line is removed
        const change = (i: number, text: string) => saveNotes({ [name]: items.map((old, n) => (n === i ? text : old)).filter(Boolean) });
        return (
            <section className="mt-8">
                <EditableText label={`${fallback} heading`} value={notes[heading] || fallback} onSave={t => saveNotes({ [heading]: t || fallback })} className="mb-2 text-base font-semibold text-text-primary" />
                <ul className="space-y-1.5">
                    {items.map((item, i) => (
                        <li key={`${i}-${item}`} className="flex gap-2"><span aria-hidden>•</span><EditableText label={fallback} value={item} onSave={t => change(i, t)} /></li>
                    ))}
                </ul>
                <AddLine label={`Add to ${fallback.toLowerCase()}`} onAdd={text => saveNotes({ [name]: [...items, text] })} />
            </section>
        );
    };

    const lines = spoken(meeting);
    return (
        <div className="flex h-full flex-col bg-bg-secondary text-sm text-text-secondary">
            <div className="flex-1 overflow-y-auto">
                <article className="mx-auto max-w-3xl select-text px-8 py-8">
                    <p className="px-1 text-xs text-text-tertiary">{dayName(meeting.date)}, {clock(meeting.date)}, {meeting.duration} min</p>
                    <EditableText label="Meeting name" value={meeting.title} onSave={rename} className="mt-1 text-2xl font-semibold text-text-primary" />

                    <div className="mb-6 mt-5 flex items-center gap-5 border-b border-border-muted">
                        {TABS.map(([id, name]) => (
                            <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`-mb-px border-b-2 pb-2 ${tab === id ? 'border-accent-primary text-text-primary' : 'border-transparent hover:text-text-primary'}`}>{name}</button>
                        ))}
                        <span className="ml-auto pb-2"><CopyButton key={tab} text={asText(meeting, tab)} label="Copy all" /></span>
                    </div>

                    {tab === 'notes' && <>
                        <Markdown text={notes.overview || meeting.summary || 'No notes were written for this meeting.'} />
                        {list('keyPoints', 'Key points')}
                        {list('actionItems', 'Action items')}
                    </>}

                    {tab === 'transcript' && (lines.length ? lines.map((l, i) => (
                        <p key={i} className="mb-3 grid grid-cols-[64px_44px_1fr] gap-2">
                            <time className="text-xs leading-5 text-text-tertiary">{l.timestamp ? clock(l.timestamp) : ''}</time>
                            <b className={l.speaker === 'user' ? 'text-accent-primary' : 'text-text-primary'}>{whoSaid(l.speaker)}</b>
                            <span>{l.text}</span>
                        </p>
                    )) : <p>Nothing was said, or nothing was heard.</p>)}

                    {tab === 'answers' && (meeting.usage?.length ? meeting.usage.map((u, i) => (
                        <section key={i} className="mb-6 border-l-2 border-border-muted pl-4">
                            <p className="text-xs text-text-tertiary">{clock(u.timestamp)}</p>
                            {u.question && <p className="mb-1 font-medium text-text-primary">{u.question}</p>}
                            <Markdown text={answerOf(u)} />
                        </section>
                    )) : <p>Eagle gave no answers in this meeting.</p>)}
                </article>
            </div>

            <form className="mx-auto mb-5 flex w-[min(560px,90%)] items-center gap-2 rounded-xl border border-border-muted bg-bg-main px-3 shadow-lg" onSubmit={e => { e.preventDefault(); if (question.trim()) { setAsking(question); setQuestion(''); } }}>
                <MessageCircleQuestion size={15} />
                <input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ask about this meeting" className="flex-1 bg-transparent py-2.5 text-text-primary outline-none" />
            </form>
            {asking && <AskPast first={asking} meeting={meeting} onClose={() => setAsking('')} />}
        </div>
    );
}

function AddLine({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
    const [text, setText] = useState('');
    return (
        <form className="mt-1.5 flex items-center gap-2 text-text-tertiary" onSubmit={e => { e.preventDefault(); if (text.trim()) onAdd(text.trim()); setText(''); }}>
            <Plus size={12} />
            <input aria-label={label} placeholder={label} value={text} onChange={e => setText(e.target.value)} className="flex-1 bg-transparent outline-none placeholder:text-text-tertiary" />
        </form>
    );
}
