import { useEffect, useState } from 'react';

interface Notes { sections?: { title: string; items: string[] }[] }
type Stage = 'found' | 'downloading' | 'ready' | 'failed';

// Unsigned Mac apps are quarantined when downloaded; this lets macOS open the new one
const MAC_FIX = 'xattr -cr /Applications/Eagle.app';

/** A card in the corner when a newer Eagle is out. Nothing downloads until the person says so. */
export function UpdateNotice() {
    const [version, setVersion] = useState('');
    const [notes, setNotes] = useState<Notes>({});
    const [stage, setStage] = useState<Stage>('found');
    const [percent, setPercent] = useState(0);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const api = window.electronAPI;
        const offs = [
            api.onUpdateAvailable(info => { setVersion(info.version); setNotes(info.parsedNotes ?? {}); setStage('found'); setOpen(true); }),
            api.onDownloadProgress(p => { setStage('downloading'); setPercent(Math.round(p.percent)); }),
            api.onUpdateDownloaded(info => { setVersion(info.version); setStage('ready'); setOpen(true); }),
            // A failed check is not worth a message, a failed download is
            api.onUpdateError(() => setStage(s => (s === 'downloading' ? 'failed' : s))),
        ];
        return () => offs.forEach(off => off());
    }, []);

    if (!open) return null;
    const download = () => {
        setStage('downloading');
        setPercent(0);
        window.electronAPI.downloadUpdate().catch(() => setStage('failed'));
    };
    const main = 'rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-black';

    return (
        <aside role="status" className="fixed bottom-5 right-5 z-[500] w-80 rounded-xl border border-border-muted bg-bg-main p-4 text-[13px] text-text-secondary shadow-2xl">
            <h2 className="font-semibold text-text-primary">Eagle {version.replace(/^v/, '')} is {stage === 'ready' ? 'ready to install' : 'out'}</h2>
            {stage === 'found' && (
                <div className="my-2 max-h-44 overflow-y-auto">
                    {notes.sections?.filter(s => s.items.length).map(s => (
                        <div key={s.title} className="mb-2"><h3 className="text-text-primary">{s.title}</h3><ul className="list-disc pl-4">{s.items.map(i => <li key={i}>{i}</li>)}</ul></div>
                    ))}
                </div>
            )}
            {stage === 'downloading' && <progress value={percent} max={100} aria-label="Download" className="my-3 h-1.5 w-full accent-amber-500" />}
            {stage === 'failed' && <p className="my-2 text-red-400">The download failed. Check your connection and try again.</p>}
            {stage === 'ready' && /Mac/i.test(navigator.platform) && (
                <p className="my-2">If macOS says the new app is damaged, run this in Terminal: <code className="select-text text-text-primary">{MAC_FIX}</code></p>
            )}
            <div className="mt-3 flex items-center justify-between">
                <button onClick={() => setOpen(false)}>{stage === 'downloading' ? 'Hide' : 'Later'}</button>
                {stage === 'downloading' && <span className="tabular-nums">{percent}%</span>}
                {(stage === 'found' || stage === 'failed') && <button onClick={download} className={main}>Download</button>}
                {stage === 'ready' && <button onClick={() => window.electronAPI.restartAndInstall()} className={main}>Install</button>}
            </div>
        </aside>
    );
}
