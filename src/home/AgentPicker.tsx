import { useEffect, useState } from 'react';
import { Briefcase, UserRound } from 'lucide-react';
import type { LiveSettings } from '../../electron/autodetect/LiveCallManager';
import { FIRST_TYPE, agentOf, type Agent } from '../../electron/meeting/meetingTypes';

const AGENTS = [
    { id: 'interview', name: 'Interview', about: 'Answers as a candidate, from your resume and job description', Icon: UserRound },
    { id: 'work', name: 'Work meeting', about: 'Client calls, sales and more, from your project documents', Icon: Briefcase },
] as const;

/** Which agent answers. It follows the meeting type, which can also change during a meeting. */
export function useAgent(): [Agent | undefined, (agent: Agent) => Promise<unknown>] {
    const [agent, setAgent] = useState<Agent>();
    useEffect(() => {
        const show = (s: LiveSettings) => setAgent(agentOf(s.meetingType));
        window.electronAPI.getLiveSettings().then(show).catch(() => { });
        return window.electronAPI.onLiveSettings(show);
    }, []);
    return [agent, picked => (picked === agent ? Promise.resolve() : window.electronAPI.setLiveSetting('meetingType', FIRST_TYPE[picked]))];
}

export function AgentPicker({ agent, onPick }: { agent?: Agent; onPick: (agent: Agent) => void }) {
    return (
        <div role="radiogroup" aria-label="Who should answer" className="mb-6 grid grid-cols-2 gap-3">
            {AGENTS.map(({ id, name, about, Icon }) => (
                <button key={id} role="radio" aria-checked={id === agent} onClick={() => onPick(id)}
                    className={`flex items-center gap-3 rounded-xl border-2 bg-bg-card px-4 py-3 text-left ${id === agent ? 'border-accent-primary' : 'border-transparent hover:border-border-muted'}`}>
                    <Icon size={22} className={`shrink-0 ${id === agent ? 'text-accent-primary' : ''}`} />
                    <span>
                        <span className="block text-sm font-semibold text-text-primary">{name}</span>
                        <span className="block text-xs">{about}</span>
                    </span>
                </button>
            ))}
        </div>
    );
}
