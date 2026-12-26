import { useEffect, type Dispatch } from 'react';
import type { Event } from './session';

const CUES = { chat: ['Chat', 'From the meeting window'], screen: ['Screen', 'From your screen'] } as const;

/** Turns everything the main process says about answers into session events. */
export function useAnswers(tell: Dispatch<Event>, onBusy: (busy: boolean) => void, onArrival: () => void) {
    useEffect(() => {
        const api = window.electronAPI;
        const offs = [
            api.onAutoAnswer(a => {
                const said = a.kind === 'question' || a.kind === 'task';
                const [label, question] = said ? [a.kind === 'task' ? 'Requirement' : a.qtype || 'Question', a.question] : CUES[a.kind as 'chat' | 'screen'];
                // The person should see when a picture of the screen went along
                tell({ type: 'asked', label: said && a.preview ? `${label} + screen` : label, question, picture: a.preview });
                onArrival();
            }),
            api.onAutoSkip(a => { tell({ type: 'repeated', question: a.previous }); onArrival(); }),
            api.onAnswer(news => {
                if (news.type !== 'piece') onBusy(false);
                tell(news);
            }),
        ];
        return () => offs.forEach(off => off());
    }, [tell, onBusy, onArrival]);
}
