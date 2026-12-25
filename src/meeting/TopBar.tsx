import { ChevronDown, ChevronUp, Pause, Play, Square } from 'lucide-react';
import logo from '../logo.png';

interface Props {
    state: 'listening' | 'paused' | 'ended';
    open: boolean;
    onOpen: (open: boolean) => void;
    onPause: () => void;
    onEnd: () => void;
    onAgain: () => void;
    onClose: () => void;
}

const BUTTON = 'flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] hover:bg-white/10';

/** Always on screen during a meeting, also when the answers are folded away. */
export function TopBar({ state, open, onOpen, onPause, onEnd, onAgain, onClose }: Props) {
    return (
        <div className="drag-region mt-2 flex select-none items-center gap-1 rounded-xl border border-white/10 bg-neutral-900/90 p-1.5 text-neutral-200 shadow-lg">
            <img src={logo} alt="Eagle" draggable={false} className="mx-1 h-5 w-5" />
            {state === 'ended' ? <>
                <span className="px-1.5 text-[12px] text-neutral-400">Meeting saved</span>
                <button onClick={onAgain} className={`${BUTTON} text-accent-primary`}>Start another</button>
                <button onClick={onClose} className={BUTTON}>Close</button>
            </> : <>
                <span role="status" className={`mr-1 flex items-center gap-1.5 text-[11px] ${state === 'paused' ? 'text-amber-400' : 'text-emerald-400'}`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />{state === 'paused' ? 'Paused' : 'Listening'}
                </span>
                <button onClick={() => onOpen(!open)} className={BUTTON}>{open ? <><ChevronUp size={13} />Fold</> : <><ChevronDown size={13} />Open</>}</button>
                <button onClick={onPause} className={BUTTON}>{state === 'paused' ? <><Play size={12} />Go on</> : <><Pause size={12} />Pause</>}</button>
                <button onClick={onEnd} title="Ends and saves the meeting" className={`${BUTTON} hover:text-red-400`}><Square size={11} fill="currentColor" />End</button>
            </>}
        </div>
    );
}
