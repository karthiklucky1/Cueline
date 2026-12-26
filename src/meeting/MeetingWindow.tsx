import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { BellRing, Camera, ChevronDown, Eye, EyeOff, Keyboard, SendHorizontal, SlidersHorizontal, X, Zap } from 'lucide-react';
import type { LiveSettings } from '../../electron/autodetect/LiveCallManager';
import { agentOf, type Agent } from '../../electron/meeting/meetingTypes';
import { startMeeting } from '../home/startMeeting';
import { KeyCaps } from '../keys/KeyCaps';
import { useKeys } from '../keys/useKeys';
import { loadModels, readableName } from '../models/models';
import { useFitWindow } from '../ui/useFitWindow';
import { useSavedSwitch } from '../ui/useSaved';
import { AnswerView, Waiting } from './AnswerView';
import ConversationPane from './Conversation';
import { Note, Practice } from './Practice';
import { EMPTY, heard, next, type ConversationLine, type Event } from './session';
import { TopBar } from './TopBar';
import { useAnswers } from './useAnswers';
import { useVoiceQuestion } from './useVoiceQuestion';

interface Picture { path: string; preview: string }
const MOST_PICTURES = 5;

const SPOKEN = 'The person repeats, in their own words, a question they were just asked. Answer that question in two to four sentences they can say aloud. Give only the answer.';
const SPOKEN_WITH_PICTURE = 'The person asks this aloud about the attached screenshot. Answer briefly and directly.';

/** The window that stays on top during a meeting. */
export function MeetingWindow() {
    const [session, tell] = useReducer(next, EMPTY);
    const [lines, setLines] = useState<ConversationLine[]>([]);
    const [pictures, setPictures] = useState<Picture[]>([]);
    const [typed, setTyped] = useState('');
    const [typing, setTyping] = useState(false);
    const [open, setOpen] = useState(true);
    const [state, setState] = useState<'listening' | 'paused' | 'ended'>('listening');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const [clickThrough, setClickThrough] = useState(false);
    const [agent, setAgent] = useState<Agent>('interview');
    const [watching, setWatching] = useState<string | null>(null);
    const [auto, setAuto] = useState(false);
    const [heardThem, setHeardThem] = useState(false);
    const [model, setModel] = useState('');
    const [transcript] = useSavedSwitch('cueline_interviewer_transcript', true);
    const { keysFor, pressed } = useKeys();
    const box = useFitWindow<HTMLDivElement>();
    const answers = useRef<HTMLDivElement>(null);

    const unfold = useCallback(() => setOpen(true), []);
    useAnswers(tell, setBusy, unfold);

    const addPicture = useCallback((p: Picture) => {
        setOpen(true);
        setPictures(all => (all.some(x => x.path === p.path) ? all : [...all, p].slice(-MOST_PICTURES)));
    }, []);

    useEffect(() => {
        const api = window.electronAPI;
        // Your own services have an id that says nothing, so look the name up
        const showModel = (id: string) => loadModels().then(all => setModel(all.find(m => m.id === id)?.name ?? readableName(id)));
        api.getModel().then(showModel).catch(() => { });
        const showSettings = (s: LiveSettings) => { setClickThrough(s.clickThrough); setAuto(s.autoAnswer && s.autoCapture); setWatching(s.watching); setAgent(agentOf(s.meetingType)); };
        api.getLiveSettings().then(showSettings).catch(() => { });
        const offs = [
            api.onModelChanged(showModel),
            api.onLiveSettings(showSettings),
            api.onListening(l => setState(s => (s === 'ended' ? s : l.paused ? 'paused' : 'listening'))),
            api.onAudioProblem(a => setProblem(`${a.source}: ${a.message}`)),
            api.onTranscript(t => {
                setLines(all => heard(all, t, Date.now()));
                if (t.speaker === 'interviewer') { setHeardThem(true); setProblem(''); }
            }),
            api.onScreenshot(addPicture),
            api.onSessionReset(() => {
                tell({ type: 'clear' });
                setLines([]); setPictures([]); setTyped(''); setProblem('');
                setBusy(false); setHeardThem(false); setState('listening'); setOpen(true);
            }),
        ];
        return () => offs.forEach(off => off());
    }, [addPicture]);

    /** Runs a request to the main process. Answers arrive as events, so only failures matter here. */
    const run = async (work: () => Promise<unknown>) => {
        setOpen(true);
        setBusy(true);
        try { await work(); } catch (e: any) { tell({ type: 'problem', text: e?.message || String(e) }); } finally { setBusy(false); }
    };
    const takePictures = () => { setPictures([]); return pictures.length ? pictures.map(p => p.path) : undefined; };

    const answerNow = () => run(async () => {
        const preview = pictures[0]?.preview;
        if (preview) tell({ type: 'asked', label: 'Screen', question: 'From your screenshot', picture: preview });
        await window.electronAPI.answerNow(takePictures());
    });
    const shortAnswer = () => run(async () => {
        const r = await window.electronAPI.shortAnswer();
        if (r.error) throw new Error(r.error);
    });
    const capture = () => run(async () => {
        const r = await window.electronAPI.captureAndAnswer();
        if (r.error) throw new Error(r.error);
    });
    const toggleAuto = async () => {
        // It can't answer by itself while that is off
        if (!auto) await window.electronAPI.setLiveSetting('autoAnswer', true);
        await window.electronAPI.setLiveSetting('autoCapture', !auto);
    };
    const change = (how: string) => run(() => window.electronAPI.changeAnswer(how));
    const recap = () => run(() => window.electronAPI.recap());
    const remind = () => run(async () => { tell({ type: 'asked', label: 'Remind me', question: 'What your documents say that has not come up yet' }); await window.electronAPI.remindMe(); });
    const questions = () => run(() => window.electronAPI.suggestQuestions());

    const ask = (question: string, instructions?: string) => run(async () => {
        tell({ type: 'asked', label: 'You asked', question, picture: pictures[0]?.preview });
        await window.electronAPI.askEagle({ text: question, pictures: takePictures(), instructions });
    });
    const sendTyped = () => {
        const question = typed.trim() || (pictures.length ? 'What is on this screenshot, and what should I say or do?' : '');
        if (!question) return;
        setTyped('');
        ask(question);
    };
    const voice = useVoiceQuestion(text => {
        if (text) ask(text, pictures.length ? SPOKEN_WITH_PICTURE : SPOKEN);
        else tell({ type: 'problem', text: 'I did not hear anything. Is your microphone on?' });
    });

    const screenshot = (take: () => Promise<Picture | null>) => take()
        .then(p => { if (p) addPicture(p); })
        .catch(e => setProblem(`Screenshot: ${e?.message ?? e}`));
    const startOver = async () => {
        await window.electronAPI.startOver();
        tell({ type: 'clear' });
        setPictures([]); setTyped(''); setBusy(false);
    };

    const actions: Record<string, () => void> = {
        'chat:whatToAnswer': answerNow,
        'general:process-screenshots': answerNow,
        'chat:shorten': () => change('shorten'),
        'chat:followUp': questions,
        'chat:recap': recap,
        'chat:answer': voice.press,
        'chat:scrollUp': () => scroll(-1),
        'chat:scrollDown': () => scroll(1),
        'general:reset-cancel': startOver,
        'general:toggle-visibility': () => window.electronAPI.toggleWindow(),
        'general:take-screenshot': () => screenshot(window.electronAPI.takeScreenshot),
        'general:selective-screenshot': () => screenshot(window.electronAPI.takePartScreenshot),
    };
    const scroll = (way: 1 | -1) => answers.current?.querySelector('.overflow-y-auto:last-child')?.scrollBy({ top: way * 100, behavior: 'smooth' });

    // The listener is added once and always finds the newest actions here
    const onKey = useRef<(e: KeyboardEvent) => void>(() => { });
    onKey.current = e => {
        const id = Object.keys(actions).find(a => pressed(e, a));
        if (id) { e.preventDefault(); actions[id](); }
    };
    useEffect(() => {
        const listen = (e: KeyboardEvent) => onKey.current(e);
        window.addEventListener('keydown', listen);
        return () => window.removeEventListener('keydown', listen);
    }, []);

    const pause = async () => {
        const api = window.electronAPI;
        try { setState((await (state === 'paused' ? api.resumeListening() : api.pauseListening())) ? 'paused' : 'listening'); } catch (e: any) { setProblem(e?.message ?? 'Could not pause.'); }
    };
    const end = () => { setState('ended'); window.electronAPI.endMeeting().catch(e => setProblem(`The meeting may not be saved: ${e?.message ?? e}`)); };
    const again = () => startMeeting().then(() => { setState('listening'); setOpen(true); }).catch(e => setProblem(e.message));

    /** Opens a small window under this one, below the button that was clicked. */
    const under = (e: React.MouseEvent) => ({
        x: window.screenX + e.currentTarget.getBoundingClientRect().left,
        y: window.screenY + (box.current?.getBoundingClientRect().bottom ?? 0) + 8,
    });

    const small = 'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[12px] text-neutral-300 hover:bg-white/10';
    const filled = transcript || session.cards.length > 0 || busy;
    return (
        <div ref={box} data-theme="dark" className="mx-auto flex w-fit flex-col items-center gap-2 text-neutral-200">
            <TopBar state={state} open={open} onOpen={setOpen} onPause={pause} onEnd={end} onAgain={again} onClose={() => window.electronAPI.showHomeWindow()} />
            {problem && <Note bad>{problem} <button onClick={() => setProblem('')} className="underline">Close</button></Note>}
            {!problem && !heardThem && !transcript && state === 'listening' && <Note>Nothing heard from the other side yet. Play some sound to test.</Note>}
            <Practice onStart={unfold} />
            {clickThrough && <Note><span className="flex items-center gap-2">Clicks go to the app behind Eagle. Turn off with <KeyCaps keys={keysFor('overlay:click-through')} /></span></Note>}
            {voice.recording && <Note>Ask your question{voice.text ? `: ${voice.text}` : ''} … then press <span className="inline-block align-middle"><KeyCaps keys={keysFor('chat:answer')} /></span> again.</Note>}

            {open && state !== 'ended' && (
                <div className={`drag-region flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl ${transcript ? 'w-[860px]' : 'w-[720px]'}`}>
                    <div className={`flex min-h-0 ${filled ? 'h-[clamp(280px,40vh,420px)]' : ''}`}>
                        {transcript && <ConversationPane lines={lines} />}
                        <div ref={answers} className="flex min-w-0 flex-1 flex-col">
                            {session.cards.length ? <AnswerView session={session} tell={tell as (e: Event) => void} /> : (
                                <div className="no-drag px-4 py-3 text-[12.5px] text-neutral-500">
                                    {busy ? <Waiting /> : <>{agent === 'work' ? 'Work meeting: answers come from your project notes and documents, not from your resume.' : <>Answers come here when the other person asks a question. For your own questions, use Type. <button onClick={() => window.electronAPI.practiceStart().then(r => { if (!r.ok) setProblem(r.error || 'Could not start the practice.'); })} className="text-accent-primary underline">Try a practice interview</button></>}
                                        <span className="mt-1 block">{!auto ? 'Auto capture is off, so questions in the chat need Capture screen.' : watching ? `Watching ${watching} for questions in the chat. Keep the chat open.` : 'Looking for your Teams, Zoom, Meet, Webex or Slack window, to catch questions in the chat.'}</span></>}
                                </div>
                            )}
                        </div>
                    </div>

                    {(typing || pictures.length > 0) && (
                        <form className="no-drag border-t border-white/5 px-3 pt-2" onSubmit={e => { e.preventDefault(); sendTyped(); }}>
                            {pictures.length > 0 && (
                                <div className="mb-2 flex items-center gap-2">
                                    {pictures.map(p => (
                                        <button key={p.path} type="button" aria-label="Remove this screenshot" onClick={() => setPictures(all => all.filter(x => x !== p))} className="group relative">
                                            <img src={p.preview} alt="Screenshot" className="h-10 rounded border border-white/20" />
                                            <X size={14} className="absolute inset-0 m-auto opacity-0 group-hover:opacity-100 group-focus:opacity-100" />
                                        </button>
                                    ))}
                                    <span className="text-[11.5px] text-neutral-400">Ask about it, or press Answer now.</span>
                                </div>
                            )}
                            <div className="flex items-center gap-2 rounded-lg bg-black/30 px-3">
                                <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} placeholder="Ask anything" className="flex-1 bg-transparent py-2 text-[13px] outline-none" />
                                <button aria-label="Send" disabled={!typed.trim() && !pictures.length} className="text-accent-primary disabled:opacity-30"><SendHorizontal size={15} /></button>
                            </div>
                        </form>
                    )}

                    <footer className="no-drag flex items-center gap-1 px-3 py-2">
                        <button onClick={answerNow} className={`${small} bg-accent-primary/15 text-accent-primary`}><Zap size={12} />Answer now</button>
                        <button onClick={shortAnswer} className={small}>Short</button>
                        <button onClick={capture} className={small}><Camera size={13} />Capture screen</button>
                        <button onClick={() => toggleAuto()} aria-pressed={auto} className={`${small} ${auto ? 'text-accent-primary' : ''}`}>{auto ? <Eye size={13} /> : <EyeOff size={13} />}Auto capture {auto ? 'on' : 'off'}</button>
                        {agent === 'work' && <button onClick={remind} className={small}><BellRing size={13} />Remind me</button>}
                        <button onClick={() => setTyping(!typing)} aria-pressed={typing} className={small}><Keyboard size={13} />Type</button>
                        <button onClick={e => window.electronAPI.toggleModelPicker(under(e))} aria-label="Model for this meeting" className={`${small} ml-auto max-w-[150px]`}><span className="truncate">{model || 'Model'}</span><ChevronDown size={12} /></button>
                        <button aria-label="Meeting settings" onClick={e => window.electronAPI.toggleQuickSettings(under(e))} className={small}><SlidersHorizontal size={14} /></button>
                    </footer>
                </div>
            )}
        </div>
    );
}
