import { useCallback, useEffect, useRef, useState } from 'react';

// The speech service needs a moment to confirm the last words after the microphone is told to finish
const LAST_WORDS_MS = 700;

/** Listens to the person's own voice between two presses, for a question said aloud to Eagle. */
export function useVoiceQuestion(onQuestion: (text: string) => void) {
    const [text, setText] = useState<string | null>(null);
    const said = useRef<{ sure: string; maybe: string } | null>(null);

    useEffect(() => window.electronAPI.onNativeAudioTranscript(t => {
        if (!said.current || t.speaker !== 'user') return;
        const { sure } = said.current;
        said.current = t.final ? { sure: `${sure} ${t.text}`.trim(), maybe: '' } : { sure, maybe: t.text };
        setText(`${said.current.sure} ${said.current.maybe}`.trim());
    }), []);

    const press = useCallback(async () => {
        if (!said.current) {
            said.current = { sure: '', maybe: '' };
            setText('');
            return;
        }
        await window.electronAPI.finalizeMicSTT().catch(() => { });
        await new Promise(r => setTimeout(r, LAST_WORDS_MS));
        const words = said.current && `${said.current.sure} ${said.current.maybe}`.trim();
        said.current = null;
        setText(null);
        if (words !== null) onQuestion(words);
    }, [onQuestion]);

    return { recording: text !== null, text: text ?? '', press };
}
