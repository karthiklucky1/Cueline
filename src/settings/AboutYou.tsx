import { useState } from 'react';
import { MeetingTime } from '../home/MeetingTime';
import { startPractice } from '../home/startMeeting';
import { TextViewer } from '../ui/TextViewer';
import { Documents } from './Documents';
import { PasteText } from './PasteText';
import { Button, Confirm, Group, Problem, Row, SwitchRow, useLoaded } from './parts';

/** Resume, job description and other documents that answers are based on. */
export function AboutYou() {
    const api = window.electronAPI;
    const [status, , reloadStatus] = useLoaded(api.profileStatus, { hasProfile: false, profileMode: false });
    const [profile, , reloadProfile] = useLoaded<any>(api.profileDetails, null);
    const [problem, setProblem] = useState('');
    const reload = () => { reloadStatus(); reloadProfile(); };

    const years = profile?.experienceYears;
    const resume = profile?.resumeSource && [
        profile.identity?.name,
        years ? `${years} ${years === 1 ? 'year' : 'years'} of experience` : '',
        profile.skills?.slice(0, 12).join(', '),
    ].filter(Boolean).join(' · ');
    const job = profile?.hasActiveJD && [`${profile.activeJD.level} level`, profile.activeJD.technologies?.slice(0, 8).join(', ')].filter(Boolean).join(' · ');

    return <>
        <Group title="About you" note="Eagle uses these in its answers. They stay on this computer, and the parts an answer needs go to the AI service you picked.">
            {status.hasProfile && <SwitchRow name="Use my resume and job description in answers" on={status.profileMode} onChange={async on => { await api.profileUse(on); reloadStatus(); }} />}
            <Source kind="resume" name="Resume" file={profile?.resumeSource} found={resume} onChanged={reload} />
            <Source kind="jd" name="Job description" file={profile?.jdSource} found={job} onChanged={reload} />
        </Group>
        <MeetingTime agent="interview" onTrain={() => { setProblem(''); startPractice().catch(e => setProblem(e?.message || 'Could not start the practice.')); }} />
        <Problem>{problem}</Problem>
        <div className="h-8" />
        <Documents agent="interview" />
    </>;
}

interface SourceProps { kind: 'resume' | 'jd'; name: string; file?: string; found?: string; onChanged: () => void }

function Source({ kind, name, file, found, onChanged }: SourceProps) {
    const [busy, setBusy] = useState(false);
    const [pasting, setPasting] = useState(false);
    const [text, setText] = useState('');
    const [problem, setProblem] = useState('');

    const pick = async () => {
        setProblem('');
        setBusy(true);
        const r = await window.electronAPI.profileAddFile(kind).catch(e => ({ success: false, cancelled: false, error: String(e?.message ?? e) }));
        setBusy(false);
        if (r.success) onChanged();
        else if (!r.cancelled) setProblem(r.error || 'Could not read that file.');
    };

    return (
        <div>
            <Row name={name} note={file ? <><b className="font-medium">{file}</b>{found && <div className="mt-0.5">{found}</div>}</> : 'A PDF, Word or text file'}>
                {file && <Confirm ask="Remove" sure={`Remove ${name.toLowerCase()}?`} onYes={async () => { await window.electronAPI.profileRemove(kind); onChanged(); }} />}
                {file && <Button onClick={() => window.electronAPI.profileText(kind).then(setText)}>View</Button>}
                <Button onClick={() => setPasting(true)} disabled={pasting}>Paste text</Button>
                <Button onClick={pick} disabled={busy}>{busy ? 'Reading…' : file ? 'Replace' : 'Add file'}</Button>
            </Row>
            <Problem>{problem}</Problem>
            {pasting && <PasteText hint={`Paste your ${name.toLowerCase()} here`} save={(title, text) => window.electronAPI.profileAddText(kind, title, text)} onDone={saved => { setPasting(false); if (saved) onChanged(); }} />}
            {text && <TextViewer title={file ?? name} text={text} onClose={() => setText('')} />}
        </div>
    );
}
