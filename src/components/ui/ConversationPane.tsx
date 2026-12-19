import React, { useEffect, useRef } from 'react';

// Left column of the overlay: who said what, in small text, with the type of each
// question the interviewer asks (About you, Behavioral, Coding, ...).

export interface ConversationLine {
    id: string;
    speaker: 'them' | 'you';
    /** Finalized words so far in this turn. */
    committed: string;
    /** committed + the words still being recognised. */
    text: string;
    final: boolean;
    at: number;
    qtype?: string;
}

const ConversationPane: React.FC<{ lines: ConversationLine[] }> = ({ lines }) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [lines]);

    return (
        <div className="w-[300px] shrink-0 border-r border-white/[0.06] flex flex-col min-h-0">
            <div className="px-3.5 pt-3 pb-1.5 text-[10px] uppercase tracking-wider text-slate-500 font-semibold flex items-center gap-1.5">
                Conversation
                <span className="w-1.5 h-1.5 rounded-full bg-green-500/70 animate-pulse" />
            </div>
            <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3.5 pb-3 space-y-2 no-drag" style={{ scrollbarWidth: 'none' }}>
                {lines.length === 0 && (
                    <div className="text-[11.5px] text-slate-500 leading-snug">Listening... what you and the interviewer say shows up here.</div>
                )}
                {lines.map(line => (
                    <div
                        key={line.id}
                        className={`text-[12px] leading-snug ${line.speaker === 'them' ? 'text-slate-200' : 'text-slate-400'} ${line.qtype ? 'border-l-2 border-amber-500/60 pl-2' : ''}`}
                    >
                        <div className="flex items-center gap-1.5 mb-0.5">
                            <span className={`text-[9.5px] font-semibold uppercase tracking-wider ${line.speaker === 'them' ? 'text-amber-400/80' : 'text-emerald-400/70'}`}>
                                {line.speaker === 'them' ? 'Them' : 'You'}
                            </span>
                            {line.qtype && (
                                <span className="px-1.5 py-[1px] rounded bg-amber-500/15 text-amber-300 text-[9.5px] font-semibold">{line.qtype}</span>
                            )}
                        </div>
                        <span>{line.committed}</span>
                        {line.text.length > line.committed.length && (
                            <span className="text-slate-500">{line.text.slice(line.committed.length)}</span>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default ConversationPane;
