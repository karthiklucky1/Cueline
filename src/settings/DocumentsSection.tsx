import React, { useEffect, useState } from 'react';
import { BookOpen, FileText, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { DocumentInfo } from '../../electron/documents/DocumentStore';

// Settings > Profile: documents used in answers, and prep notes researched on the web.
// Prep notes are drafts until you approve them; drafts are never used in answers.

const card = 'bg-bg-input rounded-xl border border-border-subtle p-5';
const primary = 'px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all bg-amber-500 text-black hover:bg-amber-400 disabled:bg-bg-input disabled:text-text-tertiary disabled:cursor-not-allowed';
const quiet = 'px-3 py-1.5 rounded-full text-xs font-medium text-text-secondary hover:bg-bg-input transition-colors';

const ErrorLine: React.FC<{ text: string }> = ({ text }) => text ? (
    <div className="mt-3 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-2 text-[11px] text-red-500 font-medium">
        <X size={12} className="shrink-0" /> {text}
    </div>
) : null;

const Draft: React.FC<{ doc: DocumentInfo; onApprove: (text: string) => void; onDiscard: () => void }> = ({ doc, onApprove, onDiscard }) => {
    const [text, setText] = useState(doc.text ?? '');
    const sources = doc.sources ?? [];
    return (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between gap-3 mb-2">
                <h5 className="text-xs font-bold text-text-primary truncate">{doc.name}</h5>
                <span className="text-[10px] font-medium text-amber-500 shrink-0">Waiting for your approval</span>
            </div>
            <textarea
                value={text}
                onChange={e => setText(e.target.value)}
                rows={14}
                aria-label={`Notes for ${doc.name}`}
                className="w-full bg-bg-input border border-border-subtle rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-amber-500/50 resize-y leading-relaxed"
            />
            {sources.length > 0 ? (
                <div className="mt-2">
                    <div className="text-[11px] font-medium text-text-secondary mb-1">Sources</div>
                    <ul className="space-y-0.5 max-h-28 overflow-y-auto">
                        {sources.map(s => (
                            <li key={s.url}>
                                <button onClick={() => window.electronAPI.openLink(s.url)} title={s.url} className="text-[11px] text-amber-500 hover:underline text-left truncate max-w-full">{s.title}</button>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                <p className="mt-2 text-[11px] text-red-500">No web sources came back. Check these notes carefully before you approve them.</p>
            )}
            {doc.suggestionsHtml && (
                <iframe title="Google Search suggestions" sandbox="allow-popups" srcDoc={doc.suggestionsHtml} className="mt-2 w-full h-14 border-0 rounded-lg" />
            )}
            <div className="flex justify-end gap-2 mt-3">
                <button onClick={onDiscard} className={quiet}>Discard</button>
                <button onClick={() => onApprove(text)} disabled={!text.trim()} className={primary}>Approve and use</button>
            </div>
        </div>
    );
};

const DocumentsSection: React.FC = () => {
    const [docs, setDocs] = useState<DocumentInfo[]>([]);
    const [adding, setAdding] = useState(false);
    const [docError, setDocError] = useState('');
    const [topic, setTopic] = useState('');
    const [researching, setResearching] = useState(false);
    const [prepError, setPrepError] = useState('');

    const refresh = async () => setDocs(await window.electronAPI.documentsList());
    useEffect(() => { refresh().catch(e => setDocError(String(e?.message || e))); }, []);

    const run = async (action: () => Promise<{ success: boolean; error?: string }>, setError: (text: string) => void) => {
        setError('');
        try {
            const result = await action();
            if (!result.success) setError(result.error || 'Something went wrong.');
            await refresh();
            return result.success;
        } catch (e: any) {
            setError(e?.message || String(e));
            return false;
        }
    };

    const add = async () => {
        setAdding(true);
        await run(() => window.electronAPI.documentsAdd(), setDocError);
        setAdding(false);
    };

    const research = async () => {
        setResearching(true);
        if (await run(() => window.electronAPI.prepResearch(topic), setPrepError)) setTopic('');
        setResearching(false);
    };

    const drafts = docs.filter(d => d.status === 'draft');
    const inUse = docs.filter(d => d.status === 'approved');

    return (
        <>
            <div className={`mt-5 ${card}`}>
                <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-bg-input border border-border-subtle flex items-center justify-center text-text-tertiary shrink-0"><BookOpen size={20} /></div>
                        <div className="min-w-0">
                            <h4 className="text-sm font-bold text-text-primary mb-0.5">Documents</h4>
                            <p className="text-xs text-text-secondary">Answers use the parts that fit the question, along with your resume and job description.</p>
                        </div>
                    </div>
                    <button onClick={add} disabled={adding} className={primary}>{adding ? 'Reading…' : 'Add files'}</button>
                </div>
                <ErrorLine text={docError} />
                {inUse.length > 0 && (
                    <ul className="mt-4 divide-y divide-border-subtle border-t border-border-subtle">
                        {inUse.map(d => (
                            <li key={d.id} className="flex items-center gap-3 py-2">
                                {d.kind === 'prep' ? <Search size={14} className="text-text-tertiary shrink-0" /> : <FileText size={14} className="text-text-tertiary shrink-0" />}
                                <span className={`text-xs truncate flex-1 ${d.enabled ? 'text-text-primary' : 'text-text-tertiary'}`} title={d.name}>{d.name}</span>
                                <label className="flex items-center gap-1.5 text-[11px] text-text-secondary cursor-pointer">
                                    <input type="checkbox" checked={d.enabled} className="accent-amber-500" onChange={e => { const on = e.target.checked; void run(() => window.electronAPI.documentsEnable(d.id, on), setDocError); }} />
                                    Use
                                </label>
                                <button onClick={() => run(() => window.electronAPI.documentsRemove(d.id), setDocError)} aria-label={`Remove ${d.name}`} title="Remove" className="p-1.5 rounded-full text-text-tertiary hover:text-red-500 hover:bg-red-500/10 transition-colors"><Trash2 size={13} /></button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className={`mt-5 ${card}`}>
                <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-bg-input border border-border-subtle flex items-center justify-center text-text-tertiary shrink-0">
                        {researching ? <RefreshCw size={20} className="animate-spin text-amber-500" /> : <Search size={20} />}
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-text-primary mb-0.5">Prep</h4>
                        <p className="text-xs text-text-secondary">Research a topic on the web before the meeting. Nothing is used in answers until you approve it.</p>
                    </div>
                </div>
                <form className="flex gap-2 mt-4" onSubmit={e => { e.preventDefault(); void research(); }}>
                    <input
                        value={topic}
                        onChange={e => setTopic(e.target.value)}
                        maxLength={300}
                        disabled={researching}
                        aria-label="Topic to research"
                        placeholder="Topic, e.g. Acme's products and recent news"
                        className="flex-1 min-w-0 bg-bg-input border border-border-subtle rounded-lg px-3 py-2 text-xs text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-amber-500/50"
                    />
                    <button type="submit" disabled={researching || topic.trim().length < 3} className={primary}>{researching ? 'Researching…' : 'Research'}</button>
                </form>
                <p className="mt-2 text-[10px] text-text-tertiary">The topic goes to your AI provider and its web search. Your resume and documents are not sent for this. The provider may charge for searches.</p>
                <ErrorLine text={prepError} />
                {drafts.map(d => (
                    <Draft
                        key={d.id}
                        doc={d}
                        onApprove={text => run(() => window.electronAPI.prepApprove(d.id, text), setPrepError)}
                        onDiscard={() => run(() => window.electronAPI.documentsRemove(d.id), setPrepError)}
                    />
                ))}
            </div>
        </>
    );
};

export default DocumentsSection;
