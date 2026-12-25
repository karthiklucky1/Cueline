import { useEffect, type Dispatch } from 'react';
import type { Event } from './session';

const CUES = { chat: ['Chat', 'From the chat'], screen: ['Screen', 'From your screen'] } as const;

/** Turns everything the main process says about answers into session events. */
export function useAnswers(tell: Dispatch<Event>, onBusy: (busy: boolean) => void, onArrival: () => void) {
    useEffect(() => {
        const api = window.electronAPI;
        const piece = (kind: string, text: string) => tell({ type: 'piece', kind, text });
        const finished = (kind: string, text?: string) => { onBusy(false); tell({ type: 'finished', kind, text }); };
        const problem = (text: string) => { onBusy(false); tell({ type: 'problem', text }); };
        const offs = [
            api.onAutoAnswer(a => {
                const [label, text] = a.kind === 'question' ? [a.qtype || 'Question', a.question] : CUES[a.kind];
                tell({ type: 'asked', label, question: text, picture: a.preview });
                onArrival();
            }),
            api.onAutoSkip(a => { tell({ type: 'repeated', question: a.previous }); onArrival(); }),

            api.onIntelligenceSuggestedAnswerToken(d => piece('answer', d.token)),
            api.onIntelligenceSuggestedAnswer(d => finished('answer', d.answer)),
            api.onIntelligenceRefinedAnswerToken(d => piece(d.intent, d.token)),
            api.onIntelligenceRefinedAnswer(d => finished(d.intent, d.answer)),
            api.onIntelligenceRecapToken(d => piece('recap', d.token)),
            api.onIntelligenceRecap(d => finished('recap', d.summary)),
            api.onIntelligenceFollowUpQuestionsToken(d => piece('questions', d.token)),
            api.onIntelligenceFollowUpQuestionsUpdate(d => finished('questions', d.questions)),
            api.onIntelligenceManualResult(d => finished('chat', d.answer)),
            api.onIntelligenceError(d => problem(d.error)),

            api.onGeminiStreamToken(t => piece('chat', t)),
            api.onGeminiStreamDone(() => finished('chat')),
            api.onGeminiStreamError(problem),
        ];
        return () => offs.forEach(off => off());
    }, [tell, onBusy, onArrival]);
}
