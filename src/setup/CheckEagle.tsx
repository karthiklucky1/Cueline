import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, Circle } from 'lucide-react';
import type { Need, Readiness } from '../../electron/api';
import { loadModels } from '../models/models';
import { Button } from '../settings/parts';

const MAC = /Mac/i.test(navigator.platform);
const SENTENCE = 'Hello, this is Eagle. If you can read this sentence, I can hear the other people in your meeting.';
const PERMISSIONS: { need: Need; name: string; why: string; allow: string }[] = [
    { need: 'microphone', name: 'Microphone', why: 'So Eagle knows what you already said.', allow: 'Press Allow, then OK in the question from your Mac.' },
    { need: 'sound', name: 'Sound of the meeting', why: 'So Eagle hears what the other people ask.', allow: 'Press Test. Eagle plays a sentence and has to hear it. Press Allow if your Mac asks.' },
    { need: 'screen', name: 'Screen', why: 'So Eagle reads questions in the meeting chat and on your screen.', allow: 'Press Allow, switch Eagle on in the list that opens, then restart Eagle. If it is on already, switch it off and on again.' },
];

export const allOn = (r: Readiness) => r.microphone && r.sound && r.screen;

/** What Eagle needs, whether it is on, and a real test of each. Shown before the first meeting and in Settings. */
export function CheckEagle({ onSettings, onState }: { onSettings?: (page: 'sound' | 'ai') => void; onState?: (ready: boolean) => void }) {
    const api = window.electronAPI;
    const [state, setState] = useState<Readiness>();
    const [keys, setKeys] = useState({ speech: true, ai: true });
    const [testing, setTesting] = useState<Need>();
    const [asked, setAsked] = useState(false);

    const look = useCallback(async () => {
        const next = await api.readiness();
        setState(next);
        onState?.(allOn(next));
        const [saved, models] = await Promise.all([api.savedKeys(), loadModels()]);
        setKeys({ speech: saved.sttProvider === 'google' ? !!saved.googleServiceAccountPath : saved.speech[saved.sttProvider], ai: models.length > 0 });
    }, [onState]);
    // The person comes back from System Settings
    useEffect(() => {
        const again = () => { look().catch(e => console.error('[Check]', e)); };
        again();
        window.addEventListener('focus', again);
        return () => window.removeEventListener('focus', again);
    }, [look]);

    if (!state) return null;
    const first = PERMISSIONS.find(p => !state[p.need])?.need;
    return (
        <div className="divide-y divide-border-muted rounded-xl bg-bg-card px-4">
            {PERMISSIONS.map(({ need, name, why, allow }) => (
                <Step key={need} name={name} on={state[need]} note={state[need] ? why : `${why} ${MAC ? allow : ''}`} buttons={<>
                    {!state[need] && need === 'screen' && asked && <Button onClick={() => api.restartEagle()}>Restart Eagle</Button>}
                    {!state[need] && need !== 'sound' && <Button main={need === first} onClick={async () => { await api.allow(need); if (need === 'screen') setAsked(true); await look(); }}>Allow</Button>}
                    {(state[need] || need === 'sound') && <Button main={need === first} onClick={() => setTesting(testing === need ? undefined : need)}>{testing === need ? 'Stop' : 'Test'}</Button>}
                </>}>
                    {testing === need && (need === 'screen' ? <ScreenTest /> : <SoundTest need={need} words={keys.speech} onHeard={look} />)}
                </Step>
            ))}
            <Step name="Speech to text" on={keys.speech} note="Turns what is said into text. Needs a key from a speech service." buttons={onSettings && !keys.speech && <Button onClick={() => onSettings('sound')}>Add key</Button>} />
            <Step name="AI service" on={keys.ai} note="Writes the answers. Needs a key from Claude, ChatGPT, Gemini or another service." buttons={onSettings && !keys.ai && <Button onClick={() => onSettings('ai')}>Add key</Button>} />
        </div>
    );
}

function Step({ name, on, note, buttons, children }: { name: string; on: boolean; note: string; buttons?: ReactNode; children?: ReactNode }) {
    return (
        <div className="py-3 text-[13px]">
            <div className="flex items-center gap-3">
                {on ? <Check size={16} className="shrink-0 text-emerald-500" /> : <Circle size={16} className="shrink-0 text-accent-primary" />}
                <div className="min-w-0 flex-1">
                    <p className="text-text-primary">{name} <span className={`ml-1 text-xs ${on ? 'text-emerald-500' : 'text-accent-primary'}`}>{on ? 'On' : 'Not on yet'}</span></p>
                    <p className="mt-0.5 text-xs">{note}</p>
                </div>
                {buttons}
            </div>
            {children && <div className="mt-2 pl-7 text-xs">{children}</div>}
        </div>
    );
}

/** Records with the same code as a meeting, and shows the words as they come. */
function SoundTest({ need, words, onHeard }: { need: 'microphone' | 'sound'; words: boolean; onHeard: () => void }) {
    const [level, setLevel] = useState(0);
    const [text, setText] = useState('');
    const [problem, setProblem] = useState('');
    const [heard, setHeard] = useState(false);
    const [waited, setWaited] = useState(false);

    useEffect(() => {
        const api = window.electronAPI;
        const device = localStorage.getItem(need === 'microphone' ? 'preferredInputDeviceId' : 'preferredOutputDeviceId') ?? undefined;
        const newer = need === 'sound' && localStorage.getItem('useExperimentalSckBackend') === 'true';
        const off = api.onSoundTest(news => {
            if (news.need !== need) return;
            if (news.level !== undefined) { setLevel(news.level); if (news.level > 0.15) setHeard(true); }
            if (news.text) setText(news.text);
            if (news.problem) setProblem(news.problem);
        });
        api.startSoundTest(need, newer ? 'sck' : device)
            .then(r => { if (!r.success) setProblem(r.error || 'The test did not start.'); })
            .catch(e => setProblem(String(e?.message ?? e)));
        // The first time, the Mac asks for permission before any sound comes
        const play = need === 'sound' ? [500, 9000].map(ms => setTimeout(() => speechSynthesis.speak(new SpeechSynthesisUtterance(SENTENCE)), ms)) : [];
        const wait = setTimeout(() => setWaited(true), 18_000);
        return () => { off(); [...play, wait].forEach(clearTimeout); speechSynthesis.cancel(); api.stopSoundTest(); };
    }, [need]);
    useEffect(() => { if (heard) onHeard(); }, [heard, onHeard]);

    return (
        <div role="status">
            <meter aria-label="Loudness" min={0} max={1} value={level} className="h-2 w-52" />
            <p>{text ? <>Eagle heard: <b className="text-text-primary">{text}</b></>
                : heard ? (words ? 'Eagle hears it. The words come in a moment.' : 'Eagle hears it. Add a speech key below to see the words.')
                    : need === 'microphone' ? 'Say a sentence.' : 'Turn your sound on. Eagle is playing a sentence.'}</p>
            {problem && <p role="alert" className="text-red-400">{problem}</p>}
            {waited && !heard && <p className="text-red-400">
                Nothing heard yet. {need === 'sound' ? <>Is the volume up? <button className="underline" onClick={() => window.electronAPI.allow(need)}>Open the permission</button> and switch Eagle on under System Audio Recording.</> : 'Check in Settings, Sound and speech, that the right microphone is chosen.'}
            </p>}
        </div>
    );
}

function ScreenTest() {
    const [picture, setPicture] = useState<string | null>();
    useEffect(() => { window.electronAPI.testScreen().then(setPicture, () => setPicture(null)); }, []);
    if (picture === undefined) return <p role="status">Taking a picture…</p>;
    return picture
        ? <><img src={picture} alt="Your screen as Eagle sees it" className="max-h-40 rounded border border-border-muted" /><p role="status" className="mt-1">This is what Eagle sees. Can you see your other windows in it? If only the desktop shows, switch the permission off and on.</p></>
        : <p role="alert" className="text-red-400">No picture came back. Switch the permission off and on, then restart Eagle.</p>;
}
