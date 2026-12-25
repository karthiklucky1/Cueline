import { useEffect, type Dispatch } from 'react';
import type { Event } from './session';

const CUES = { chat: ['Chat', 'From the chat'], screen: ['Screen', 'From your screen'] } as const;

/** Turns everything the main process says about answers into session events. */
export function useAnswers(tell: Dispatch<Event>, onBusy: (busy: boolean) => void, onArrival: () => void) {
    useEffect(() => {
        const api = window.electronAPI;
        const offs = [
            api.onAutoAnswer(a => {
                const [label, question] = a.kind === 'question' ? [a.qtype || 'Question', a.question] : CUES[a.kind];
                tell({ type: 'asked', label, question, picture: a.preview });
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
