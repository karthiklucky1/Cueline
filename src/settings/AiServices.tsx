import { useEffect, useState } from 'react';
import { CLOUD, CLOUD_SERVICES, loadModels, type CloudService, type Model } from '../models/models';
import { curlProblem } from './curlCheck';
import { Button, Choice, Confirm, Group, KeyRow, Problem, Row, SwitchRow, useLoaded, type Option } from './parts';

const LINKS: Record<CloudService, string> = {
    gemini: 'https://aistudio.google.com/app/apikey',
    openai: 'https://platform.openai.com/api-keys',
    claude: 'https://console.anthropic.com/settings/keys',
    groq: 'https://console.groq.com/keys',
};

export function AiServices() {
    const api = window.electronAPI;
    const [saved, , reloadSaved] = useLoaded<any>(api.getStoredCredentials, {});
    const [models, , reloadModels] = useLoaded<Model[]>(loadModels, []);
    const [model, setModel] = useLoaded(async () => (await api.getDefaultModel()).model, '');
    const [fast, setFast] = useLoaded(async () => (await api.getGroqFastTextMode()).enabled, false);
    const [problem, setProblem] = useState('');
    const reload = () => { reloadSaved(); reloadModels(); };
    useEffect(() => api.onGroqFastTextChanged(setFast), []);

    const storeKey: Record<CloudService, (key: string) => Promise<{ success: boolean; error?: string }>> = {
        gemini: api.setGeminiApiKey, openai: api.setOpenaiApiKey, claude: api.setClaudeApiKey, groq: api.setGroqApiKey,
    };
    const changeFast = (on: boolean) => { setFast(on); localStorage.setItem('cueline_groq_fast_text', String(on)); api.setGroqFastTextMode(on); };
    const pickModel = async (id: string) => {
        setModel(id);
        const r = await api.setDefaultModel(id);
        setProblem(r.success ? '' : r.error || 'Could not change the model.');
    };
    const has = (s: CloudService) => !!saved[`has${s[0].toUpperCase()}${s.slice(1)}Key`];

    return <>
        <Group title="Model for answers" note="If it fails, Eagle tries the other services you have a key for.">
            <Row name="Model"><Choice label="Model for answers" value={model} options={models.map((m): Option => [m.id, `${m.name} (${m.from})`])} onChange={pickModel} /></Row>
            {has('groq') && <SwitchRow name="Fast answers" note="Text answers come from Groq, whichever model is picked." on={fast} onChange={changeFast} />}
            <Problem>{problem}</Problem>
        </Group>
        <Group title="AI services" note="One key is enough to start.">
            {CLOUD_SERVICES.map(s => (
                <div key={s}>
                    <KeyRow
                        name={CLOUD[s].name} link={LINKS[s]} saved={has(s)} canTestSaved onChanged={reload} save={storeKey[s]}
                        test={key => api.testLlmConnection(s, key || undefined)}
                    />
                    {has(s) && <PreferredModel service={s} value={saved[`${s}PreferredModel`] ?? ''} onChanged={reload} />}
                </div>
            ))}
        </Group>
        <Ollama onChanged={reloadModels} />
        <OwnServices onChanged={reloadModels} />
    </>;
}

/** Lets the person use a model of a service that Eagle doesn't list itself. */
function PreferredModel({ service, value, onChanged }: { service: CloudService; value: string; onChanged: () => void }) {
    const [list, setList] = useState<Option[] | null>(null);
    const [note, setNote] = useState('');
    const load = async () => {
        setNote('Loading…');
        const r = await window.electronAPI.fetchProviderModels(service, '');
        setNote(r.success ? '' : r.error || 'Could not load the list.');
        if (r.models) setList(r.models.map((m): Option => [m.id, m.label]));
    };
    return (
        <div className="flex items-center gap-3 pb-3 text-xs text-text-secondary">
            {list ? <Choice label={`Extra ${CLOUD[service].name} model`} value={value} options={list} onChange={async id => { await window.electronAPI.setProviderPreferredModel(service, id); onChanged(); }} />
                : <button onClick={load} className="underline hover:text-text-primary">{value ? `Extra model: ${value}. Change` : 'Choose another model'}</button>}
            {note}
        </div>
    );
}

function Ollama({ onChanged }: { onChanged: () => void }) {
    const [models, , reload] = useLoaded(window.electronAPI.getAvailableOllamaModels, []);
    const [note, setNote] = useState('');
    const start = async () => {
        setNote('Starting…');
        const r = await window.electronAPI.ensureOllamaRunning();
        setNote(r.success ? 'Ollama is running. Add a model with: ollama pull llama3' : 'Ollama was not found. Install it from ollama.com, then try again.');
        reload();
        onChanged();
    };
    return (
        <Group title="On this computer" note="Ollama runs models on your own computer, without a key.">
            <Row name={models.length ? `Ollama, ${models.length} ${models.length === 1 ? 'model' : 'models'}` : 'Ollama'} note={models.join(', ') || note || 'No models found.'}>
                {!models.length && <Button onClick={start} disabled={note === 'Starting…'}>Look for Ollama</Button>}
            </Row>
        </Group>
    );
}

interface Own { id: string; name: string; curlCommand: string; responsePath?: string }

function OwnServices({ onChanged }: { onChanged: () => void }) {
    const [list, , reload] = useLoaded<Own[]>(window.electronAPI.getCustomProviders, []);
    const [form, setForm] = useState<Own | null>(null);
    const [problem, setProblem] = useState('');
    const changed = () => { reload(); onChanged(); };

    const save = async () => {
        if (!form) return;
        const wrong = form.name.trim() ? curlProblem(form.curlCommand) : 'Give it a name.';
        if (wrong) return setProblem(wrong);
        const r = await window.electronAPI.saveCustomProvider(form);
        if (!r.success) return setProblem(r.error || 'Could not save it.');
        setForm(null);
        setProblem('');
        changed();
    };
    const field = 'mt-1 w-full rounded-lg bg-bg-input px-3 py-1.5 text-text-primary outline-none focus:ring-1 focus:ring-accent-primary';

    return (
        <Group title="Your own service" note="Any AI service that can be called with a curl command.">
            {list.map(p => (
                <Row key={p.id} name={p.name}>
                    <Button onClick={() => setForm(p)}>Edit</Button>
                    <Confirm ask="Delete" sure="Delete it?" onYes={async () => { await window.electronAPI.deleteCustomProvider(p.id); changed(); }} />
                </Row>
            ))}
            {!form && <Row name={list.length ? 'Another one' : 'None yet'}><Button onClick={() => setForm({ id: crypto.randomUUID(), name: '', curlCommand: '', responsePath: '' })}>Add</Button></Row>}
            {form && (
                <form className="space-y-3 py-4 text-[13px] text-text-secondary" onSubmit={e => { e.preventDefault(); save(); }}>
                    <label className="block">Name<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={field} /></label>
                    <label className="block">curl command
                        <textarea rows={5} spellCheck={false} value={form.curlCommand} onChange={e => setForm({ ...form, curlCommand: e.target.value })} placeholder={`curl http://localhost:11434/api/generate -d '{"model": "llama3", "prompt": "{{TEXT}}"}'`} className={`${field} font-mono text-xs`} />
                    </label>
                    <p className="text-xs"><code>{'{{TEXT}}'}</code> becomes the question with everything the AI needs. <code>{'{{IMAGE_BASE64}}'}</code> becomes the screenshot, if there is one.</p>
                    <label className="block">Where the answer is in the reply (optional)<input value={form.responsePath ?? ''} onChange={e => setForm({ ...form, responsePath: e.target.value })} placeholder="choices[0].message.content" className={`${field} font-mono text-xs`} /></label>
                    <Problem>{problem}</Problem>
                    <div className="flex justify-end gap-2"><Button onClick={() => { setForm(null); setProblem(''); }}>Cancel</Button><Button type="submit" main>Save</Button></div>
                </form>
            )}
        </Group>
    );
}
