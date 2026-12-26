import { useEffect, useState } from 'react';
import { Files } from 'lucide-react';
import type { Agent } from '../../electron/meeting/meetingTypes';

/** One line on what the picked agent knows, and the way to add to it or look at it. */
export function Material({ agent, onOpen }: { agent: Agent; onOpen: () => void }) {
    const [names, setNames] = useState<string[]>([]);
    useEffect(() => {
        const api = window.electronAPI;
        const load = async () => {
            const [docs, profile] = await Promise.all([api.documentsList(), agent === 'interview' ? api.profileDetails() : null]);
            const own = docs.filter(d => d.enabled && d.status === 'approved' && (!d.agent || d.agent === agent)).map(d => d.name);
            setNames([profile?.resumeSource && 'Resume', profile?.jdSource && 'Job description', ...own].filter(Boolean));
        };
        const read = () => { load().catch(() => { }); };
        read();
        // Settings open over this page, so look again when they have closed
        const every = setInterval(read, 2000);
        return () => clearInterval(every);
    }, [agent]);

    return (
        <button onClick={onOpen} className="mt-3 flex w-full items-center gap-4 rounded-xl bg-bg-card px-5 py-4 text-left text-[13px] hover:brightness-110">
            <Files size={20} className="shrink-0 text-accent-primary" />
            <span className="min-w-0 flex-1">
                <span className="block font-medium text-text-primary">What Eagle knows</span>
                <span className="block truncate text-xs">{names.length ? names.join(', ') : agent === 'work' ? 'Add files or paste text about your project' : 'Add your resume, job description and other files'}</span>
            </span>
            <span className="shrink-0">{names.length ? 'Add or view' : 'Add'}</span>
        </button>
    );
}
