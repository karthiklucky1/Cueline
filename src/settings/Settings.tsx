import { useEffect, useState, type ComponentType } from 'react';
import { X } from 'lucide-react';
import { About } from './About';
import { AboutYou } from './AboutYou';
import { AiServices } from './AiServices';
import { CalendarPage } from './CalendarPage';
import { General } from './General';
import { Keys } from './Keys';
import { Sound } from './Sound';
import { WorkPage } from './WorkPage';

const PAGES = {
    general: ['General', General],
    you: ['Interviews', AboutYou],
    work: ['Work meetings', WorkPage],
    ai: ['AI services', AiServices],
    sound: ['Sound and speech', Sound],
    keys: ['Shortcuts', Keys],
    calendar: ['Calendar', CalendarPage],
    about: ['About', About],
} satisfies Record<string, [string, ComponentType]>;

export type SettingsPage = keyof typeof PAGES;

export function Settings({ first, onClose }: { first: SettingsPage; onClose: () => void }) {
    const [page, setPage] = useState(first);
    const Page = PAGES[page][1];

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div role="dialog" aria-label="Settings" className="no-drag fixed inset-0 z-[400] flex bg-bg-main text-text-secondary">
            <nav className="drag-region flex w-56 shrink-0 flex-col gap-0.5 bg-bg-sidebar px-3 pt-14 text-[13px]">
                {(Object.keys(PAGES) as SettingsPage[]).map(id => (
                    <button key={id} aria-current={id === page ? 'page' : undefined} onClick={() => setPage(id)} className={`rounded-lg px-3 py-2 text-left ${id === page ? 'bg-bg-active text-text-primary' : 'hover:text-text-primary'}`}>{PAGES[id][0]}</button>
                ))}
            </nav>
            <main key={page} className="flex-1 overflow-y-auto px-10 py-12"><div className="mx-auto max-w-2xl"><Page /></div></main>
            <button aria-label="Close settings" onClick={onClose} className="absolute right-4 top-3 p-2 hover:text-text-primary"><X size={18} /></button>
        </div>
    );
}
