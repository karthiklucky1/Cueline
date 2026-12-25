import { useEffect, useState, type ReactNode } from 'react';
import { Switch } from '../ui/Switch';

export function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
    return (
        <section className="mb-8">
            <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
            {note && <p className="mt-0.5 text-xs text-text-secondary">{note}</p>}
            <div className="mt-3 divide-y divide-border-muted rounded-xl bg-bg-card px-4">{children}</div>
        </section>
    );
}

export function Row({ name, note, children }: { name: ReactNode; note?: ReactNode; children?: ReactNode }) {
    return (
        <div className="flex min-h-[52px] items-center gap-4 py-2.5 text-[13px]">
            <div className="min-w-0 flex-1">
                <div className="text-text-primary">{name}</div>
                {note && <div className="mt-0.5 text-xs text-text-secondary">{note}</div>}
            </div>
            {children}
        </div>
    );
}

export function SwitchRow({ name, note, on, onChange }: { name: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
    return <Row name={name} note={note}><Switch label={name} on={on} onChange={onChange} /></Row>;
}

export type Option = [value: string, text: string];

export function Choice({ label, value, options, onChange, disabled }: { label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean }) {
    return (
        <select aria-label={label} value={value} disabled={disabled} onChange={e => onChange(e.target.value)} className="max-w-[230px] rounded-lg border border-border-muted bg-bg-input px-2 py-1.5 text-[13px] text-text-primary disabled:opacity-50">
            {!options.some(o => o[0] === value) && <option value={value}>{value || 'Choose'}</option>}
            {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
    );
}

export function Button({ children, onClick, disabled, main, type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; main?: boolean; type?: 'button' | 'submit' }) {
    return (
        <button type={type} onClick={onClick} disabled={disabled} className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] disabled:opacity-40 ${main ? 'bg-accent-primary font-medium text-black' : 'bg-bg-item-active text-text-primary hover:brightness-110'}`}>
            {children}
        </button>
    );
}

export const Problem = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="py-2 text-xs text-red-400">{children}</p> : null);

export interface Result { success: boolean; error?: string }

/** Reads something from the main process when the page opens. */
export function useLoaded<T>(load: () => Promise<T>, first: T): [T, (value: T) => void, () => void] {
    const [value, setValue] = useState(first);
    const reload = () => { load().then(setValue).catch(e => console.error('[settings]', e)); };
    useEffect(reload, []);
    return [value, setValue, reload];
}

interface KeyProps {
    name: string;
    saved: boolean;
    link: string;
    /** Gets '' to try the key that is already saved, where the service allows that. */
    test: (key: string) => Promise<Result>;
    save: (key: string) => Promise<Result>;
    canTestSaved?: boolean;
    onChanged: () => void;
}

/** One secret key: checked with the service before it is saved, and never shown again. */
export function KeyRow({ name, saved, link, test, save, canTestSaved, onChanged }: KeyProps) {
    const [key, setKey] = useState('');
    const [state, setState] = useState<'idle' | 'checking' | 'works' | 'refused'>('idle');
    const [problem, setProblem] = useState('');
    const typed = key.trim();

    const store = async (value: string) => {
        const r = await save(value);
        if (!r.success) return setProblem(r.error || 'Could not save the key.');
        setKey('');
        setProblem('');
        onChanged();
    };
    const check = async () => {
        setState('checking');
        setProblem('');
        const r: Result = await test(typed).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setState(r.success ? 'works' : 'refused');
        if (!r.success) setProblem(r.error || `${name} did not accept the key.`);
        else if (typed) await store(typed);
    };

    return (
        <form className="py-3 text-[13px]" onSubmit={e => { e.preventDefault(); if (typed) check(); }}>
            <div className="mb-1.5 flex items-center gap-3">
                <span className="text-text-primary">{name}</span>
                {saved && <span className="text-xs text-emerald-500">Key saved</span>}
                {state === 'works' && <span role="status" className="text-xs text-emerald-500">It works</span>}
                <button type="button" onClick={() => window.electronAPI.openExternal(link)} className="ml-auto text-xs text-text-secondary underline hover:text-text-primary">Get a key</button>
            </div>
            <div className="flex gap-2">
                <input
                    type="password"
                    autoComplete="off"
                    aria-label={`${name} key`}
                    value={key}
                    placeholder={saved ? 'Paste a new key to replace it' : 'Paste your key'}
                    onChange={e => { setKey(e.target.value); setState('idle'); setProblem(''); }}
                    className="min-w-0 flex-1 rounded-lg bg-bg-input px-3 py-1.5 text-text-primary outline-none focus:ring-1 focus:ring-accent-primary"
                />
                {typed ? <Button type="submit" main disabled={state === 'checking'}>{state === 'checking' ? 'Checking…' : 'Save'}</Button>
                    : saved && canTestSaved && <Button onClick={check} disabled={state === 'checking'}>{state === 'checking' ? 'Checking…' : 'Test'}</Button>}
                {saved && !typed && <Confirm ask="Remove" sure="Remove key?" onYes={() => store('')} />}
            </div>
            <Problem>{problem}</Problem>
            {state === 'refused' && typed && <button type="button" onClick={() => store(typed)} className="text-xs underline">Save it anyway</button>}
        </form>
    );
}

/** A button that asks again in its own place before it acts. */
export function Confirm({ ask, sure, onYes }: { ask: string; sure: string; onYes: () => void }) {
    const [asked, setAsked] = useState(false);
    return (
        <button type="button" onBlur={() => setAsked(false)} onClick={() => { if (asked) onYes(); setAsked(!asked); }} className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] ${asked ? 'bg-red-500/20 text-red-400' : 'text-text-secondary hover:text-red-400'}`}>
            {asked ? sure : ask}
        </button>
    );
}
