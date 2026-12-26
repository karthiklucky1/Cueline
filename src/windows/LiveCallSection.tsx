import React, { useEffect, useState } from 'react';
import { Sparkles, BellRing, Eye, MousePointer2, SquareDashedMousePointer, GraduationCap, Users } from 'lucide-react';
import type { LiveSettings } from '../../electron/autodetect/LiveCallManager';

// "Live call" controls in the quick settings popup: auto-answer, pop-up,
// see-through overlay, click-through and the watched chat area.

const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);
const MOD = isMac ? ['⌘', '⌥'] : ['Ctrl', 'Alt'];

const Keys: React.FC<{ keys: string[] }> = ({ keys }) => (
    <div className="flex gap-0.5 opacity-60">
        {keys.map((k, i) => (
            <div key={i} className="px-1 py-0.5 rounded border border-white/10 bg-white/5 text-[9px] text-slate-400 font-medium min-w-[16px] text-center">{k}</div>
        ))}
    </div>
);

const Toggle: React.FC<{ on: boolean; onClick: () => void; title?: string }> = ({ on, onClick, title }) => (
    <button
        title={title}
        onClick={onClick}
        className={`shrink-0 w-[30px] h-[18px] rounded-full p-[1.5px] transition-all duration-300 active:scale-[0.92] ${on ? 'bg-amber-500 shadow-[0_2px_10px_rgba(245,165,36,0.35)]' : 'bg-white/10'}`}
    >
        <div className={`w-[15px] h-[15px] rounded-full bg-black shadow-sm transition-transform duration-300 ${on ? 'translate-x-[12px]' : 'translate-x-0'}`} />
    </button>
);

const Row: React.FC<{ icon: React.ReactNode; label: string; active?: boolean; children?: React.ReactNode; sub?: React.ReactNode }> = ({ icon, label, active, children, sub }) => (
    <div className="px-3 py-1.5 hover:bg-white/5 rounded-lg transition-colors duration-200 group cursor-default">
        <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
                <span className={`transition-colors ${active ? 'text-amber-400' : 'text-slate-500 group-hover:text-slate-300'}`}>{icon}</span>
                <span className={`text-[12px] font-medium truncate transition-colors ${active ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'}`}>{label}</span>
            </div>
            {children}
        </div>
        {sub}
    </div>
);

const MEETING_TYPES: Array<{ id: LiveSettings['meetingType']; label: string; hint: string }> = [
    { id: 'interview', label: 'Interview', hint: 'Two short paragraphs in your own voice' },
    { id: 'coding', label: 'Coding', hint: 'Approach, full code, complexity, edge cases' },
    { id: 'work', label: 'Work meeting', hint: 'Like a colleague on the project, from your work documents, without your resume' },
    { id: 'presentation', label: 'Presenting', hint: 'One-line answer, a few points, a way back to your talk' },
    { id: 'board', label: 'Board', hint: 'Bottom line, why, risk, next step' },
];

const LiveCallSection: React.FC = () => {
    const [s, setS] = useState<LiveSettings | null>(null);
    const [practiceOn, setPracticeOn] = useState(false);
    const [practiceMsg, setPracticeMsg] = useState('');

    useEffect(() => {
        window.electronAPI?.getLiveSettings?.().then(setS).catch(() => { });
        const off = window.electronAPI?.onLiveSettings?.(setS);
        const offPractice = window.electronAPI?.onPractice?.(state => {
            setPracticeOn(state.running);
            setPracticeMsg(state.finished ? 'Practice finished.' : '');
        });
        return () => { off?.(); offPractice?.(); };
    }, []);

    const togglePractice = async () => {
        setPracticeMsg('');
        if (practiceOn) {
            await window.electronAPI.practiceStop();
            setPracticeOn(false);
            return;
        }
        const r = await window.electronAPI.practiceStart();
        if (r.ok) setPracticeOn(true);
        else setPracticeMsg(r.error || 'Could not start the practice.');
    };

    if (!s) return null;

    const set = (key: keyof LiveSettings, value: any) => {
        window.electronAPI.setLiveSetting(key, value).then(setS).catch(console.error);
    };
    const pct = Math.round(s.overlayOpacity * 100);

    return (
        <>
            <div className="px-3 pt-1 pb-0.5 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Live call</div>

            <Row
                icon={<Users className="w-3.5 h-3.5" />}
                label="Meeting type"
                active
                sub={
                    <div className="grid grid-cols-2 gap-1 mt-1.5 pl-7">
                        {MEETING_TYPES.map(t => (
                            <button
                                key={t.id}
                                title={t.hint}
                                onClick={() => set('meetingType', t.id)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${s.meetingType === t.id ? 'bg-amber-500/20 text-amber-300' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                }
            />

            <Row icon={<Sparkles className="w-3.5 h-3.5" />} label="Auto-answer" active={s.autoAnswer}>
                <Toggle on={s.autoAnswer} onClick={() => set('autoAnswer', !s.autoAnswer)} title={`${MOD.join('')}A`} />
            </Row>

            <Row icon={<BellRing className="w-3.5 h-3.5" />} label="Pop up for answers" active={s.autoPopup}>
                <Toggle on={s.autoPopup} onClick={() => set('autoPopup', !s.autoPopup)} />
            </Row>

            <Row
                icon={<Eye className="w-3.5 h-3.5" />}
                label={`See-through ${100 - pct}%`}
                active={pct < 100}
                sub={
                    <div className="flex items-center gap-2 mt-1.5 pl-7">
                        <input
                            type="range"
                            min={30}
                            max={100}
                            step={5}
                            value={pct}
                            onChange={e => set('overlayOpacity', Number(e.target.value) / 100)}
                            className="w-full accent-amber-500 h-1 cursor-pointer"
                            aria-label="Overlay opacity"
                        />
                    </div>
                }
            >
                <Keys keys={[...MOD, '↑↓']} />
            </Row>

            <Row icon={<MousePointer2 className="w-3.5 h-3.5" />} label="Click-through" active={s.clickThrough}>
                <Toggle on={s.clickThrough} onClick={() => set('clickThrough', !s.clickThrough)} title={`${MOD.join('')}G`} />
            </Row>

            <Row
                icon={<SquareDashedMousePointer className="w-3.5 h-3.5" />}
                label={s.chatArea ? 'Watching chat' : 'Chat area'}
                active={!!s.chatArea && s.chatWatch}
                sub={
                    <div className="flex items-center gap-1.5 mt-1.5 pl-7">
                        <button
                            onClick={() => window.electronAPI.pickChatArea()}
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 transition-colors"
                        >
                            {s.chatArea ? 'Change' : 'Pick area'}
                        </button>
                        {s.chatArea && (
                            <button
                                onClick={() => set('chatArea', null)}
                                className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/5 text-slate-400 hover:bg-white/10 transition-colors"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                }
            >
                {s.chatArea && <Toggle on={s.chatWatch} onClick={() => set('chatWatch', !s.chatWatch)} />}
            </Row>

            <Row
                icon={<GraduationCap className="w-3.5 h-3.5" />}
                label="Practice interview"
                active={practiceOn}
                sub={practiceMsg ? <div className="mt-1 pl-7 text-[10.5px] text-amber-300/90 leading-snug">{practiceMsg}</div> : undefined}
            >
                <button
                    onClick={togglePractice}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${practiceOn ? 'bg-red-500/15 text-red-300 hover:bg-red-500/25' : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'}`}
                >
                    {practiceOn ? 'Stop' : 'Start'}
                </button>
            </Row>

            <div className="h-px bg-white/[0.04] my-0.5 mx-2" />
        </>
    );
};

export default LiveCallSection;
