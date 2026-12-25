import { useEffect, useState, type ReactNode } from 'react';
import { Camera, EyeOff, Eye, FileUser, Rabbit, ScrollText, PanelTopClose } from 'lucide-react';
import LiveCallSection from '../components/LiveCallSection';
import { KeyCaps } from '../keys/KeyCaps';
import { useKeys } from '../keys/useKeys';
import { Switch } from '../ui/Switch';
import { useFitWindow } from '../ui/useFitWindow';
import { useSavedSwitch } from '../ui/useSaved';

function Line({ icon, text, hint, children }: { icon: ReactNode; text: string; hint?: string; children: ReactNode }) {
    return (
        <div title={hint} className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[12px] text-neutral-300 hover:bg-white/5">
            <span className="text-neutral-500">{icon}</span>
            <span className="flex-1 truncate">{text}</span>
            {children}
        </div>
    );
}

/** The popup behind the gear in the meeting window. */
export default function QuickSettings() {
    const box = useFitWindow<HTMLDivElement>();
    const { keysFor } = useKeys();
    const [hidden, setHidden] = useState(false);
    const [fast, setFast] = useState(false);
    const [groqKey, setGroqKey] = useState(false);
    const [resume, setResume] = useState<{ on: boolean } | null>(null);
    const [transcript, setTranscript] = useSavedSwitch('cueline_interviewer_transcript', true);

    useEffect(() => {
        const api = window.electronAPI;
        const refresh = () => {
            api.getUndetectable().then(setHidden).catch(() => { });
            api.getGroqFastTextMode().then(r => setFast(r.enabled)).catch(() => { });
            api.getStoredCredentials().then(k => setGroqKey(!!k?.hasGroqKey)).catch(() => { });
            api.profileGetStatus().then(p => setResume(p.hasProfile ? { on: p.profileMode } : null)).catch(() => { });
        };
        refresh();
        window.addEventListener('focus', refresh);
        const offHidden = api.onUndetectableChanged(setHidden);
        const offFast = api.onGroqFastTextChanged(setFast);
        return () => { window.removeEventListener('focus', refresh); offHidden(); offFast(); };
    }, []);

    const changeFast = async (on: boolean) => {
        setFast(on);
        localStorage.setItem('cueline_groq_fast_text', String(on));
        const r = await window.electronAPI.setGroqFastTextMode(on);
        if (!r.success) setFast(!on);
    };
    const changeResume = async (on: boolean) => {
        setResume({ on });
        const r = await window.electronAPI.profileSetMode(on);
        if (!r.success) setResume({ on: !on });
    };

    return (
        <div ref={box} className="w-[230px] rounded-2xl border border-white/10 bg-neutral-900/90 p-2">
            <Line icon={hidden ? <EyeOff size={14} /> : <Eye size={14} />} text="Hide from screen share">
                <Switch label="Hide from screen share" on={hidden} onChange={on => { setHidden(on); window.electronAPI.setUndetectable(on); }} />
            </Line>
            <Line icon={<Rabbit size={14} />} text="Fast answers" hint={groqKey ? 'Uses Groq for text answers' : 'Needs a Groq key in Settings'}>
                <Switch label="Fast answers" on={fast && groqKey} disabled={!groqKey} onChange={changeFast} />
            </Line>
            <Line icon={<ScrollText size={14} />} text="Show transcript">
                <Switch label="Show transcript" on={transcript} onChange={setTranscript} />
            </Line>
            {resume && (
                <Line icon={<FileUser size={14} />} text="Use my resume">
                    <Switch label="Use my resume" on={resume.on} onChange={changeResume} />
                </Line>
            )}
            <hr className="mx-2 my-1 border-white/5" />
            <LiveCallSection />
            <Line icon={<PanelTopClose size={14} />} text="Show or hide"><KeyCaps keys={keysFor('general:toggle-visibility')} /></Line>
            <Line icon={<Camera size={14} />} text="Screenshot"><KeyCaps keys={keysFor('general:take-screenshot')} /></Line>
        </div>
    );
}
