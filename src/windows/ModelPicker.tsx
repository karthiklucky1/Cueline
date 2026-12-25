import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { loadModels, type Model } from '../models/models';

/** The small list that opens from the model name in the meeting window. */
export default function ModelPicker() {
    const [models, setModels] = useState<Model[] | null>(null);
    const [current, setCurrent] = useState('');
    const [problem, setProblem] = useState('');

    useEffect(() => {
        const api = window.electronAPI;
        const refresh = () => {
            loadModels().then(setModels);
            api.getCurrentLlmConfig().then(c => setCurrent(c.model)).catch(() => { });
        };
        refresh();
        // The window is hidden rather than closed, so look again each time it opens
        window.addEventListener('focus', refresh);
        const off = api.onModelChanged(setCurrent);
        return () => { window.removeEventListener('focus', refresh); off(); };
    }, []);

    const pick = async (id: string) => {
        const before = current;
        setCurrent(id);
        setProblem('');
        const result = await window.electronAPI.setModel(id).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        if (!result.success) {
            setCurrent(before);
            setProblem(result.error || 'Could not switch the model');
        }
    };

    return (
        <div className="flex h-[200px] w-[140px] flex-col overflow-y-auto rounded-2xl border border-white/10 bg-neutral-900/90 p-1.5 text-neutral-300">
            {problem && <p role="alert" className="px-2 py-1 text-[10px] text-red-300">{problem}</p>}
            {!models && <p className="m-auto text-[11px] text-neutral-500">Loading…</p>}
            {models?.length === 0 && <p className="m-auto px-2 text-center text-[11px] text-neutral-500">Add an AI key in Settings first.</p>}
            {models?.map((m, i) => (
                <div key={m.id}>
                    {m.from !== models[i - 1]?.from && <div className="px-2 pb-0.5 pt-1.5 text-[9px] uppercase tracking-wide text-neutral-500">{m.from}</div>}
                    <button
                        title={m.id}
                        aria-pressed={m.id === current}
                        onClick={() => pick(m.id)}
                        className={`flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-[11.5px] ${m.id === current ? 'bg-white/10 text-white' : 'hover:bg-white/5'}`}
                    >
                        <span className="flex-1 truncate">{m.name}</span>
                        {m.id === current && <Check size={12} className="text-accent-primary" />}
                    </button>
                </div>
            ))}
        </div>
    );
}
