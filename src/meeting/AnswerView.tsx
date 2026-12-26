import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CopyButton, Markdown } from '../ui/Markdown';
import { shown, wholeText, type Event, type Session } from './session';

const HEADINGS: Record<string, string> = { shorten: 'Shorter', recap: 'So far', remind: "Don't forget", questions: 'You could ask', change: 'Changed' };

export function Waiting() {
    return <p role="status" className="animate-pulse text-neutral-500">Thinking…</p>;
}

/** One question and its answer. Arrows go to the earlier ones. */
export function AnswerView({ session, tell }: { session: Session; tell: (e: Event) => void }) {
    const at = shown(session);
    const card = session.cards[at];
    const box = useRef<HTMLDivElement>(null);
    // A new card starts at its top and stays there while it is being written, so it can be read
    useEffect(() => { box.current?.scrollTo(0, 0); }, [card.id]);
    const arrow = 'rounded p-0.5 hover:bg-white/10 disabled:opacity-25';

    return <>
        <header className="flex items-start gap-2 border-b border-white/5 px-4 py-2.5 text-[12px]">
            {card.label && <b className="shrink-0 font-semibold text-accent-primary">{card.label}</b>}
            <p title={card.question} className="line-clamp-2 min-w-0 flex-1 text-neutral-400">{card.question}</p>
            <div className="no-drag flex shrink-0 items-center gap-1 text-neutral-400">
                {session.cards.length > 1 && <>
                    <button aria-label="Earlier answer" disabled={at === 0} onClick={() => tell({ type: 'show', index: at - 1 })} className={arrow}><ChevronLeft size={14} /></button>
                    <span className="tabular-nums">{at + 1}/{session.cards.length}</span>
                    <button aria-label="Later answer" disabled={at === session.cards.length - 1} onClick={() => tell({ type: 'show', index: at + 1 })} className={arrow}><ChevronRight size={14} /></button>
                </>}
                {wholeText(card) && <CopyButton key={card.id} text={wholeText(card)} />}
            </div>
        </header>
        <div ref={box} className="no-drag flex-1 space-y-3 overflow-y-auto px-4 py-3 text-[13.5px] text-neutral-200">
            {session.again && <p className="text-[11.5px] text-emerald-400">They asked this before. This was your answer.</p>}
            {card.picture && <img src={card.picture} alt="The screenshot this is about" className="max-h-20 rounded" />}
            {!card.parts.length && <Waiting />}
            {card.parts.map((p, i) => p.kind === 'problem' ? <p key={i} role="alert" className="text-red-300">{p.text}</p> : (
                <section key={i}>
                    {HEADINGS[p.kind] && <h3 className="mb-1 text-[11.5px] font-semibold text-accent-primary">{HEADINGS[p.kind]}</h3>}
                    {p.text ? <Markdown text={p.text} /> : <Waiting />}
                </section>
            ))}
        </div>
    </>;
}
