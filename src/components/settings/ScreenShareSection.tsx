import React, { useEffect, useState } from 'react';
import { MonitorX, Copy, Check, Loader2 } from 'lucide-react';

// Cueline: staying out of screen shares. A test you can run in 5 seconds, and on the Mac the
// "hide while I share" switch with a learn step.

type StealthInfo = Awaited<ReturnType<typeof window.electronAPI.stealthGet>>;

const card = 'bg-bg-item-surface rounded-xl p-5 border border-border-subtle';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors';

export default function ScreenShareSection() {
    const [info, setInfo] = useState<StealthInfo | null>(null);
    const [testing, setTesting] = useState(false);
    const [result, setResult] = useState<{ text: string; hiddenInMeetingApps: boolean | null } | null>(null);
    const [copied, setCopied] = useState(false);
    const [learnStep, setLearnStep] = useState<'idle' | 'baseline' | 'share' | 'reading'>('idle');
    const [learnMsg, setLearnMsg] = useState('');

    const refresh = () => window.electronAPI?.stealthGet?.().then(setInfo).catch(() => { });

    useEffect(() => {
        refresh();
        const off = window.electronAPI?.onShareState?.(() => refresh());
        return () => { off?.(); };
    }, []);

    if (!info) return null;
    const isMac = info.platform === 'darwin';
    const macMajor = parseInt(info.osVersion.split('.')[0] || '0', 10);

    const runTest = async () => {
        setTesting(true);
        setResult(null);
        try {
            setResult(await window.electronAPI.stealthTest());
        } catch (e: any) {
            setResult({ text: `The test failed: ${e?.message || e}`, hiddenInMeetingApps: null });
        } finally {
            setTesting(false);
            refresh();
        }
    };

    const learn = async () => {
        setLearnMsg('');
        if (learnStep === 'idle') {
            setLearnStep('baseline');
            const r = await window.electronAPI.shareLearnBegin();
            if (!r.ok) { setLearnStep('idle'); setLearnMsg(r.error || 'Could not start.'); return; }
            setLearnStep('share');
            return;
        }
        if (learnStep === 'share') {
            setLearnStep('reading');
            const r = await window.electronAPI.shareLearnFinish();
            setLearnStep('idle');
            setLearnMsg(r.ok
                ? `Learned. Cueline will now hide when it sees: ${(r.learned || []).map(s => s.label).join('; ')}. You can stop sharing.`
                : r.error || 'Nothing learned.');
            refresh();
        }
    };

    return (
        <div className={card}>
            <div className="flex items-center gap-2 mb-1">
                <MonitorX size={18} className="text-text-primary" />
                <h3 className="text-lg font-bold text-text-primary">Screen sharing</h3>
            </div>
            <p className="text-xs text-text-secondary mb-4 leading-relaxed">
                {isMac
                    ? macMajor >= 15
                        ? 'On macOS 15 and newer, apps that share your entire screen (new Teams, Zoom) can capture Cueline even when Undetectable is on. Apple has no way to block that, so Cueline can hide itself while you share. Sharing one window instead of the whole screen keeps Cueline out.'
                        : 'With Undetectable on, macOS keeps Cueline out of screen shares on this version.'
                    : 'With Undetectable on, Windows leaves Cueline out of every screen share and recording (Windows 10 version 2004 or newer).'}
            </p>

            {/* The test */}
            <div className="flex items-center justify-between gap-4">
                <div>
                    <div className="text-sm font-medium text-text-primary">Test it on this computer</div>
                    <div className="text-xs text-text-secondary">Shows small pink test boxes for a moment and checks which ones a screen capture can see.</div>
                </div>
                <button
                    onClick={runTest}
                    disabled={testing}
                    className={`${btn} shrink-0 flex items-center gap-1.5 bg-accent-primary/15 text-accent-primary hover:bg-accent-primary/25 disabled:opacity-60`}
                >
                    {testing && <Loader2 size={12} className="animate-spin" />}
                    {testing ? 'Testing…' : 'Run test'}
                </button>
            </div>
            {result && (
                <div className="mt-3">
                    <div className={`text-xs font-medium mb-1.5 ${result.hiddenInMeetingApps ? 'text-emerald-400' : result.hiddenInMeetingApps === false ? 'text-red-400' : 'text-text-secondary'}`}>
                        {result.hiddenInMeetingApps ? 'Hidden from full-screen sharing' : result.hiddenInMeetingApps === false ? 'Visible when sharing the entire screen' : 'Could not finish the test'}
                    </div>
                    <pre className="text-[11px] leading-snug text-text-secondary bg-bg-main rounded-lg p-3 whitespace-pre-wrap font-mono max-h-56 overflow-y-auto">{result.text}</pre>
                    <button
                        onClick={() => { navigator.clipboard.writeText(result.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                        className={`${btn} mt-2 flex items-center gap-1.5 bg-bg-main text-text-secondary hover:text-text-primary`}
                    >
                        {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy results'}
                    </button>
                </div>
            )}

            {/* Mac: hide while sharing */}
            {isMac && (
                <div className="mt-5 pt-4 border-t border-border-subtle space-y-3">
                    <div className="flex items-center justify-between gap-4">
                        <div>
                            <div className="text-sm font-medium text-text-primary">Hide while I share my screen</div>
                            <div className="text-xs text-text-secondary">
                                During a call, Cueline disappears when a screen share starts and comes back when it stops.
                                {info.sharing ? ` Sharing detected now (${info.shareReason}).` : ''}
                                {info.watcherError ? ` Watcher problem: ${info.watcherError}` : ''}
                            </div>
                        </div>
                        <div
                            onClick={async () => { await window.electronAPI.stealthSet('autoHideOnShare', !info.autoHideOnShare); refresh(); }}
                            className={`w-11 h-6 shrink-0 rounded-full relative cursor-pointer transition-colors ${info.autoHideOnShare ? 'bg-accent-primary' : 'bg-bg-toggle-switch border border-border-muted'}`}
                        >
                            <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${info.autoHideOnShare ? 'translate-x-5' : 'translate-x-0'}`} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                        <div>
                            <div className="text-sm font-medium text-text-primary">Teach Cueline what your share looks like</div>
                            <div className="text-xs text-text-secondary leading-relaxed">
                                {learnStep === 'share'
                                    ? 'Now start sharing your screen in Teams (or Zoom, Meet), then click "I\'m sharing now".'
                                    : learnStep === 'baseline' || learnStep === 'reading'
                                        ? 'Watching…'
                                        : 'Cueline already knows common share toolbars. For extra safety: click Start, start a share in your meeting app, then click "I\'m sharing now".'}
                            </div>
                            {info.signatures.length > 0 && (
                                <div className="text-[11px] text-text-tertiary mt-1">
                                    Learned: {info.signatures.map(s => s.label).join('; ')}{' '}
                                    <button className="text-amber-400 hover:underline" onClick={async () => { await window.electronAPI.shareForget(); refresh(); }}>Forget</button>
                                </div>
                            )}
                            {learnMsg && <div className="text-[11px] text-amber-300 mt-1">{learnMsg}</div>}
                        </div>
                        <button
                            onClick={learn}
                            disabled={learnStep === 'baseline' || learnStep === 'reading'}
                            className={`${btn} shrink-0 flex items-center gap-1.5 bg-accent-primary/15 text-accent-primary hover:bg-accent-primary/25 disabled:opacity-60`}
                        >
                            {(learnStep === 'baseline' || learnStep === 'reading') && <Loader2 size={12} className="animate-spin" />}
                            {learnStep === 'share' ? "I'm sharing now" : 'Start'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
