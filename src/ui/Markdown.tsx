import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as Colored } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
    const [done, setDone] = useState(false);
    const copy = async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
    };
    return <button onClick={copy} className="text-[11px] opacity-60 hover:opacity-100">{done ? 'Copied' : label}</button>;
}

function CodeBlock({ code, language }: { code: string; language: string }) {
    return (
        <div className="my-2 overflow-hidden rounded-lg bg-neutral-900 text-neutral-200">
            <div className="flex justify-between px-3 py-1 text-[11px] text-neutral-400"><span>{language || 'code'}</span><CopyButton text={code} /></div>
            <Colored language={language || 'text'} style={vscDarkPlus} wrapLongLines customStyle={{ margin: 0, background: 'none', padding: '4px 12px 12px', fontSize: 12.5 }}>
                {code}
            </Colored>
        </div>
    );
}

// react-markdown calls the same component for `word` and for a fenced block. Only a block
// has a language or more than one line.
function Code({ className, children }: { className?: string; children?: ReactNode }) {
    const text = String(children ?? '');
    const language = className?.match(/language-(\S+)/)?.[1] ?? '';
    if (language || text.includes('\n')) return <CodeBlock code={text.replace(/\n$/, '')} language={language} />;
    return <code className="rounded bg-neutral-500/20 px-1 font-mono text-[0.92em]">{text}</code>;
}

const PARTS = {
    code: Code,
    pre: ({ children }: { children?: ReactNode }) => <>{children}</>,
    a: ({ href, children }: { href?: string; children?: ReactNode }) => (
        <a href={href} onClick={e => { e.preventDefault(); if (href) window.electronAPI.openExternal(href); }}>{children}</a>
    ),
};

/** Text from an AI, with headings, lists, tables, code and formulas. Styled by `.md` in index.css. */
export function Markdown({ text }: { text: string }) {
    return (
        <div className="md">
            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={PARTS}>{text}</ReactMarkdown>
        </div>
    );
}
