// Eagle's own resume + job description store (open source).
// Natively kept this feature in a closed paid module; Eagle stores the text
// locally and adds it to every answer prompt so answers use your real experience.

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { speechTerms } from './speechTerms';
import { experienceYears, summarizeJD, summarizeResume, JDSummary, ResumeSummary } from './profileText';

const MAX_RESUME_CHARS = 30_000;
const MAX_JD_CHARS = 6000;

interface StoredDoc {
    fileName: string;
    /** Title you typed when pasting text (optional). */
    title?: string;
    text: string;
    addedAt: string;
}

interface StoredProfile {
    resume: StoredDoc | null;
    jd: StoredDoc | null;
    /** Use the profile in answers. */
    mode: boolean;
}

export async function extractText(filePath: string): Promise<string> {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.pdf') {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { PDFParse } = require('pdf-parse');
        const parser = new PDFParse({ data: fs.readFileSync(filePath) });
        try {
            const result = await parser.getText();
            return String(result.text || '');
        } finally {
            await parser.destroy?.();
        }
    }
    if (ext === '.docx') {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const mammoth = require('mammoth');
        const result = await mammoth.extractRawText({ path: filePath });
        return String(result.value || '');
    }
    if (ext === '.txt' || ext === '.md') {
        return fs.readFileSync(filePath, 'utf8');
    }
    throw new Error('Use a PDF, Word (.docx) or text file.');
}

function clean(text: string): string {
    return text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export class ProfileStore {
    private static instance: ProfileStore | null = null;
    private data: StoredProfile = { resume: null, jd: null, mode: true };
    private readonly file: string;

    static getInstance(): ProfileStore {
        if (!this.instance) this.instance = new ProfileStore();
        return this.instance;
    }

    private constructor() {
        this.file = path.join(app.getPath('userData'), 'cueline-profile.json');
        try {
            if (fs.existsSync(this.file)) {
                const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
                this.data = { resume: parsed.resume ?? null, jd: parsed.jd ?? null, mode: parsed.mode ?? true };
            }
        } catch (e) {
            console.error('[ProfileStore] Could not read profile:', e);
        }
    }

    private save(): void {
        try {
            fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
        } catch (e) {
            console.error('[ProfileStore] Could not save profile:', e);
        }
    }

    async addFile(kind: 'resume' | 'jd', filePath: string): Promise<{ success: boolean; error?: string }> {
        try {
            const text = clean(await extractText(filePath));
            if (text.length < 40) {
                return { success: false, error: 'No readable text found. If it is a scanned PDF, try a Word or text version.' };
            }
            const max = kind === 'resume' ? MAX_RESUME_CHARS : MAX_JD_CHARS;
            this.data[kind] = { fileName: path.basename(filePath), text: text.slice(0, max), addedAt: new Date().toISOString() };
            if (kind === 'resume') this.data.mode = true;
            this.save();
            return { success: true };
        } catch (e: any) {
            return { success: false, error: e?.message || String(e) };
        }
    }

    /** Pasted text instead of a file, with an optional title. */
    addText(kind: 'resume' | 'jd', title: string, text: string): { success: boolean; error?: string } {
        if (kind !== 'resume' && kind !== 'jd') return { success: false, error: 'Unknown document type.' };
        const body = clean(String(text || ''));
        if (body.length < 40) {
            return { success: false, error: 'Paste a bit more text (at least a few lines).' };
        }
        const t = String(title || '').trim().slice(0, 120);
        const max = kind === 'resume' ? MAX_RESUME_CHARS : MAX_JD_CHARS;
        this.data[kind] = {
            fileName: t || (kind === 'resume' ? 'Pasted resume' : 'Pasted job description'),
            title: t || undefined,
            text: body.slice(0, max),
            addedAt: new Date().toISOString(),
        };
        if (kind === 'resume') this.data.mode = true;
        this.save();
        return { success: true };
    }

    remove(kind: 'resume' | 'jd'): void {
        this.data[kind] = null;
        this.save();
    }

    setMode(enabled: boolean): void {
        this.data.mode = enabled;
        this.save();
    }

    hasResume(): boolean {
        return !!this.data.resume;
    }

    textOf(kind: 'resume' | 'jd'): string {
        return this.data[kind]?.text ?? '';
    }

    getStatus(): { hasProfile: boolean; profileMode: boolean; name?: string; role?: string; totalExperienceYears?: number } {
        const r = this.data.resume ? summarizeResume(this.data.resume.text) : null;
        return { hasProfile: !!this.data.resume, profileMode: this.data.mode, name: r?.name, role: r?.role, totalExperienceYears: r?.experienceYears };
    }

    /** Shape the existing Profile screen expects. */
    getProfileData(): any {
        const r: ResumeSummary | null = this.data.resume ? summarizeResume(this.data.resume.text) : null;
        const j: JDSummary | null = this.data.jd ? summarizeJD(this.data.jd.text) : null;
        if (!r && !j) return null;
        return {
            identity: r ? { name: r.name, email: r.email } : undefined,
            experienceYears: r?.experienceYears ?? 0,
            projectCount: r?.projectCount ?? 0,
            nodeCount: r?.skills.length ?? 0,
            skills: r?.skills ?? [],
            hasActiveJD: !!j,
            activeJD: j ? { title: this.data.jd?.title || j.title, company: '', level: j.level, technologies: j.technologies } : undefined,
            resumeSource: this.data.resume?.fileName,
            jdSource: this.data.jd?.fileName,
        };
    }

    /** Tech words from your resume and job description, for speech recognition hints. */
    getKeyterms(): string[] {
        const text = `${this.data.resume?.text ?? ''}\n${this.data.jd?.text ?? ''}`;
        return speechTerms(text);
    }

        /** Text added to the answer prompt, or '' when off or empty. */
    getPromptContext(): string {
        if (!this.data.mode) return '';
        const parts: string[] = [];
        if (this.data.resume) {
            parts.push(`CANDIDATE RESUME (the candidate's real background; use only these facts for their experience, employers, projects and numbers):\n${this.data.resume.text}`);
            const years = experienceYears(this.data.resume.text);
            if (years > 0) parts.push(`TOTAL WORK EXPERIENCE: about ${years} year${years === 1 ? '' : 's'}. Use this when asked how long the candidate has worked.`);
        }
        if (this.data.jd) {
            parts.push(`JOB DESCRIPTION (the role the candidate is interviewing for; connect answers to it where it fits):\n${this.data.jd.text}`);
        }
        return parts.join('\n\n');
    }
}
