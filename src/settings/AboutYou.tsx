import { useState } from 'react';
import DocumentsSection from '../components/settings/DocumentsSection';
import PasteTextPanel from '../components/settings/PasteTextPanel';
import { Button, Confirm, Group, Problem, Row, SwitchRow, useLoaded, type Result } from './parts';

/** Resume, job description and other documents that answers are based on. */
export function AboutYou() {
    const api = window.electronAPI;
    const [status, , reloadStatus] = useLoaded(api.profileGetStatus, { hasProfile: false, profileMode: false });
    const [profile, , reloadProfile] = useLoaded<any>(api.profileGetProfile, null);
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
            {status.hasProfile && <SwitchRow name="Use my resume and job description in answers" on={status.profileMode} onChange={async on => { await api.profileSetMode(on); reloadStatus(); }} />}
            <Source kind="resume" name="Resume" file={profile?.resumeSource} found={resume} add={api.profileUploadResume} remove={api.profileDelete} onChanged={reload} />
            <Source kind="jd" name="Job description" file={profile?.jdSource} found={job} add={api.profileUploadJD} remove={api.profileDeleteJD} onChanged={reload} />
        </Group>
        <DocumentsSection />
    </>;
}

interface SourceProps {
    kind: 'resume' | 'jd'; name: string; file?: string; found?: string;
    add: (path: string) => Promise<Result>; remove: () => Promise<Result>; onChanged: () => void;
}

function Source({ kind, name, file, found, add, remove, onChanged }: SourceProps) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');

    const pick = async () => {
        setProblem('');
        const chosen = await window.electronAPI.profileSelectFile();
        if (!chosen.filePath) return setProblem(chosen.error ?? '');
        setBusy(true);
        const r = await add(chosen.filePath).catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setBusy(false);
        if (r.success) onChanged();
        else setProblem(r.error || 'Could not read that file.');
    };

    return (
        <div className="pb-3">
            <Row name={name} note={file ? <><b className="font-medium">{file}</b>{found && <div className="mt-0.5">{found}</div>}</> : 'A PDF, Word or text file'}>
                {file && <Confirm ask="Remove" sure={`Remove ${name.toLowerCase()}?`} onYes={async () => { await remove(); onChanged(); }} />}
                <Button onClick={pick} disabled={busy}>{busy ? 'Reading…' : file ? 'Replace' : 'Add file'}</Button>
            </Row>
            <Problem>{problem}</Problem>
            <PasteTextPanel kind={kind} current={file} onSaved={onChanged} />
        </div>
    );
}
