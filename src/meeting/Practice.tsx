import { useEffect, useState } from 'react';
import { CopyButton } from '../ui/Markdown';

type State = Parameters<Parameters<Window['electronAPI']['onPractice']>[0]>[0];

/** Progress and result of a practice interview, where the computer asks the questions. */
export function Practice({ onStart }: { onStart: () => void }) {
    const [p, setP] = useState<State>({ running: false });
    useEffect(() => window.electronAPI.onPractice(s => { setP(s); if (s.running) onStart(); }), [onStart]);

    if (p.running) return (
        <Note>Practice question {p.index} of {p.total}. Eagle should show: <b className="text-neutral-100">{p.expect}</b> <button onClick={() => window.electronAPI.practiceStop()} className="underline">Stop</button></Note>
    );
    if (!p.finished) return null;
    const r = p.summary;
    return (
        <Note>
            Practice is over.
            {r && ` Heard ${r.heard} of ${r.total}, understood ${r.rightType}.`}
            {!!r?.echoLeaks && ` Your microphone picked up the speakers ${r.echoLeaks} times.`}
            {r?.speed && r.speed !== 'normal' && ' The sound came in at the wrong speed.'}
            {' '}{p.report && <CopyButton text={p.report} label="Copy report" />} <button onClick={() => setP({ running: false })} className="underline">Close</button>
        </Note>
    );
}

export function Note({ children, bad }: { children: React.ReactNode; bad?: boolean }) {
    return <div role={bad ? 'alert' : 'status'} className={`max-w-[560px] rounded-lg px-3 py-1.5 text-[11.5px] ${bad ? 'bg-red-950 text-red-200' : 'bg-neutral-900/90 text-neutral-300'}`}>{children}</div>;
}
