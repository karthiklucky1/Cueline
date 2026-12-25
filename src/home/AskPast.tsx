import { useCallback, useEffect, useRef, useState } from 'react';
import { SendHorizontal, X } from 'lucide-react';
import { CopyButton, Markdown } from '../ui/Markdown';
import type { Meeting } from '../../electron/storage/MeetingStore';

interface Turn { question: string; answer: string; state: 'waiting' | 'writing' | 'done' | 'failed' }

/** Sends one question and reports the answer as it is written. */
async function ask(question: string, meeting: Meeting | undefined, onText: (piece: string) => void): Promise<string> {
    const id = crypto.randomUUID(); // a late piece never lands under a newer question
    const off = window.electronAPI.onPastAnswer(news => { if (news.id === id) onText(news.piece); });
    try {
        const { answer, error } = await window.electronAPI.askPast(id, question, meeting?.id);
        if (!answer) throw new Error(error || 'No answer came back.');
        return answer;
    } finally {
        off();
    }
}

/** Questions about one meeting, or about all of them when `meeting` is left out. */
export function AskPast({ first, meeting, onClose }: { first: string; meeting?: Meeting; onClose: () => void }) {
    const [turns, setTurns] = useState<Turn[]>([]);
    const [text, setText] = useState('');
    const end = useRef<HTMLDivElement>(null);
    const running = useRef(false);

    const send = useCallback(async (question: string) => {
        if (!question.trim() || running.current) return;
        const update = (change: (t: Turn) => Turn) => setTurns(all => [...all.slice(0, -1), change(all[all.length - 1])]);
        setTurns(all => [...all, { question, answer: '', state: 'waiting' }]);
        setText('');

        // Words can arrive faster than the screen redraws, so show them once per frame
        let whole = '', frame = 0;
        running.current = true;
        const answering = ask(question, meeting, piece => {
            whole += piece;
            frame ||= requestAnimationFrame(() => { frame = 0; update(t => ({ ...t, answer: whole, state: 'writing' })); });
        });
        try {
            const answer = await answering;
            cancelAnimationFrame(frame);
            update(t => ({ ...t, answer, state: 'done' }));
        } catch (e: any) {
            cancelAnimationFrame(frame);
            update(t => ({ ...t, answer: whole || e.message, state: 'failed' }));
        } finally {
            running.current = false;
        }
    }, [meeting]);

    const started = useRef(false);
    useEffect(() => {
        if (!started.current) { started.current = true; send(first); }
    }, [first, send]);
    useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [turns]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const busy = ['waiting', 'writing'].includes(turns[turns.length - 1]?.state ?? '');
    return (
        <div role="dialog" aria-label="Ask about your meetings" className="absolute inset-0 z-[300] flex items-end bg-black/50" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="mx-auto flex h-[82%] w-full max-w-3xl flex-col rounded-t-2xl bg-bg-main text-text-primary shadow-2xl">
                <div className="flex items-center justify-between px-5 py-3 text-xs text-text-tertiary">
                    <span className="truncate">{meeting ? meeting.title : 'All meetings'}</span>
                    <button aria-label="Close" onClick={onClose} className="hover:text-text-primary"><X size={16} /></button>
                </div>
                <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-4 text-sm">
                    {turns.map((t, i) => (
                        <div key={i} className="space-y-2">
                            <p className="ml-auto w-fit max-w-[80%] rounded-xl bg-bg-active px-3 py-2">{t.question}</p>
                            {t.state === 'waiting' && <p className="animate-pulse text-text-tertiary">Looking…</p>}
                            {t.state === 'failed' ? <p role="alert" className="text-red-400">{t.answer}</p> : <Markdown text={t.answer} />}
                            {t.state === 'done' && <CopyButton text={t.answer} />}
                        </div>
                    ))}
                    <div ref={end} />
                </div>
                <form className="m-4 flex items-center gap-2 rounded-xl bg-bg-input px-3" onSubmit={e => { e.preventDefault(); send(text); }}>
                    <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Ask something else" className="flex-1 bg-transparent py-2.5 text-sm outline-none" />
                    <button aria-label="Send" disabled={busy || !text.trim()} className="text-accent-primary disabled:opacity-30"><SendHorizontal size={16} /></button>
                </form>
            </div>
        </div>
    );
}
