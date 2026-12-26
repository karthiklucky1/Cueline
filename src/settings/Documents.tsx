import { useEffect, useState } from 'react';
import { FileText, Loader2, Search, Type } from 'lucide-react';
import type { DocumentInfo } from '../../electron/documents/DocumentStore';
import { MAX_DOCS } from '../../electron/documents/limits';
import type { Agent } from '../../electron/meeting/meetingTypes';
import { Switch } from '../ui/Switch';
import { TextViewer } from '../ui/TextViewer';
import { PasteText } from './PasteText';
import { Button, Confirm, Group, Problem, type Result } from './parts';

const ICONS = { file: FileText, text: Type, prep: Search };
const TEXTS = {
    interview: { note: 'Projects, stories, company info. Answers use the parts that fit the question.', topic: "Acme's products and recent news" },
    work: { note: 'Requirements, chats, emails, meeting notes. Answers use the parts that fit the question.', topic: 'How SSO works with Azure AD' },
};

/** Files, pasted texts and web research of one agent, each with a look at what Eagle read. */
export function Documents({ agent }: { agent: Agent }) {
    const api = window.electronAPI;
    const [docs, setDocs] = useState<DocumentInfo[]>([]);
    const [busy, setBusy] = useState<'' | 'files' | 'research'>('');
    const [pasting, setPasting] = useState(false);
    const [topic, setTopic] = useState('');
    const [problem, setProblem] = useState('');
    const [open, setOpen] = useState<{ title: string; text: string } | null>(null);

    const load = async () => setDocs((await api.documentsList()).filter(d => !d.agent || d.agent === agent));
    useEffect(() => { load().catch(e => setProblem(String(e?.message ?? e))); }, []);

    const full = docs.length >= MAX_DOCS;

    const run = async (work: () => Promise<Result>, name: typeof busy = '') => {
        setProblem('');
        setBusy(name);
        const r = await work().catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setBusy('');
        if (!r.success) setProblem(r.error || 'That did not work.');
        await load().catch(() => { });
        return r.success;
    };
    const view = (d: DocumentInfo) => api.documentText(d.id).then(text => setOpen({ title: d.name, text })).catch(e => setProblem(String(e?.message ?? e)));
    const research = async () => { if (await run(() => api.prepResearch(topic, agent), 'research')) setTopic(''); };

    return <>
        <Group title="Documents" note={TEXTS[agent].note}>
            <div className="flex items-center gap-2 py-3">
                <span className="flex-1 text-xs text-text-tertiary">{docs.length} of {MAX_DOCS}</span>
                {busy === 'files' && <Loader2 size={14} className="animate-spin" />}
                <Button onClick={() => setPasting(true)} disabled={pasting || full}>Paste text</Button>
                <Button main onClick={() => run(() => api.documentsAdd(agent), 'files')} disabled={!!busy || full}>Add files</Button>
            </div>
            {pasting && <PasteText hint="Paste or type anything: a chat, an email, a prompt, notes" save={(title, text) => api.documentsAddText(title, text, agent)} onDone={saved => { setPasting(false); if (saved) void load(); }} />}
            {docs.filter(d => d.status === 'approved').map(d => {
                const Icon = ICONS[d.kind];
                return (
                    <div key={d.id} className="flex items-center gap-3 py-2 text-[13px]">
                        <Icon size={15} className="shrink-0 text-text-tertiary" />
                        <button onClick={() => view(d)} title="See what Eagle read" className={`min-w-0 flex-1 truncate text-left hover:underline ${d.enabled ? 'text-text-primary' : 'text-text-tertiary'}`}>{d.name}</button>
                        {!d.agent && <span className="text-xs text-text-tertiary">Both agents</span>}
                        <Confirm ask="Remove" sure="Remove?" onYes={() => run(() => api.documentsRemove(d.id))} />
                        <Switch label={`Use ${d.name}`} on={d.enabled} onChange={on => run(() => api.documentsEnable(d.id, on))} />
                    </div>
                );
            })}
            {problem && <Problem>{problem}</Problem>}
        </Group>

        <Group title="Research on the web" note="Notes on a topic, with sources. You check them before they are used. Only the topic is sent. Your AI service may charge for searches.">
            <form className="flex gap-2 py-3" onSubmit={e => { e.preventDefault(); void research(); }}>
                <input aria-label="Topic to research" placeholder={`Topic, e.g. ${TEXTS[agent].topic}`} maxLength={300} value={topic} disabled={!!busy} onChange={e => setTopic(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-bg-input px-3 py-1.5 text-[13px] text-text-primary placeholder:text-text-tertiary focus:outline-none" />
                <Button type="submit" disabled={!!busy || full || topic.trim().length < 3}>{busy === 'research' ? 'Researching…' : 'Research'}</Button>
            </form>
            {docs.filter(d => d.status === 'draft').map(d => (
                <Draft key={d.id} doc={d} onUse={text => run(() => api.prepApprove(d.id, text))} onDiscard={() => run(() => api.documentsRemove(d.id))} />
            ))}
        </Group>
        {open && <TextViewer {...open} onClose={() => setOpen(null)} />}
    </>;
}

/** Research notes are never used before the user has read them. */
function Draft({ doc, onUse, onDiscard }: { doc: DocumentInfo; onUse: (text: string) => void; onDiscard: () => void }) {
    const [text, setText] = useState(doc.text ?? '');
    return (
        <div className="space-y-2 py-3 text-[13px]">
            <p className="text-text-primary">{doc.name} <span className="text-xs text-accent-primary">Not used yet</span></p>
            <textarea aria-label={`Notes for ${doc.name}`} rows={14} value={text} onChange={e => setText(e.target.value)} className="w-full resize-y rounded-lg border border-border-subtle bg-bg-input px-3 py-2 text-text-primary focus:outline-none" />
            {doc.sources?.length ? (
                <ul className="max-h-28 overflow-y-auto text-xs">
                    {doc.sources.map(s => <li key={s.url}><button onClick={() => window.electronAPI.openLink(s.url)} title={s.url} className="max-w-full truncate text-left text-accent-primary hover:underline">{s.title}</button></li>)}
                </ul>
            ) : <p className="text-xs text-red-400">No web sources came back. Check these notes carefully before you use them.</p>}
            {doc.suggestionsHtml && <iframe title="Google Search suggestions" sandbox="allow-popups" srcDoc={doc.suggestionsHtml} className="h-14 w-full rounded-lg border-0" />}
            <div className="flex justify-end gap-2">
                <Button onClick={onDiscard}>Discard</Button>
                <Button main disabled={!text.trim()} onClick={() => onUse(text)}>Use these notes</Button>
            </div>
        </div>
    );
}
