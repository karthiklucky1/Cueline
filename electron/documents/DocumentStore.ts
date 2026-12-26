// Documents used in answers, next to the resume and job description: files the user adds,
// and prep notes they approved. Stored only on this computer. See docs/DOCUMENTS.md.

import { app } from 'electron';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Agent } from '../meeting/meetingTypes';
import { extractText } from '../profile/ProfileStore';
import { MAX_DOCS } from './limits';
import { PassageIndex, formatPassages } from './search';

const MAX_DOC_CHARS = 500_000;
const TITLE_CHARS = 50;
/** Up to this size everything is sent; above it, only the parts that fit the question. */
const SEND_ALL_CHARS = 6000;
const MAX_CONTEXT_CHARS = 6000;
const MAX_OVERVIEW_CHARS = 60_000;
/** About 30 pages. More makes each question slower and dearer, and the search finds the right parts then. */
const MAX_WHOLE_CHARS = 60_000;

export interface Source {
    title: string;
    url: string;
}

export interface StoredDocument {
    id: string;
    name: string;
    /** `text` was typed or pasted. */
    kind: 'file' | 'text' | 'prep';
    /** Which agent uses it. Documents from before there were two have none, and both use them. */
    agent?: Agent;
    /** A draft is never used in answers. */
    status: 'draft' | 'approved';
    enabled: boolean;
    text: string;
    sources?: Source[];
    /** Search suggestions that Google asks apps to show next to its results. */
    suggestionsHtml?: string;
    addedAt: string;
}

/** What the settings screen gets. The full text only for drafts, which are reviewed there. */
export interface DocumentInfo extends Omit<StoredDocument, 'text'> {
    chars: number;
    text?: string;
}

/** Documents without an agent belong to both. */
export const usedBy = (doc: { agent?: Agent }, agent: Agent): boolean => !doc.agent || doc.agent === agent;

export type Result = { success: boolean; error?: string };

export class DocumentStore {
    private static instance: DocumentStore | null = null;
    private docs: StoredDocument[] = [];
    private readonly index = new Map<Agent, PassageIndex>();
    private readonly file = path.join(app.getPath('userData'), 'eagle-documents.json');

    static getInstance(): DocumentStore {
        if (!this.instance) this.instance = new DocumentStore();
        return this.instance;
    }

    private constructor() {
        try {
            if (fs.existsSync(this.file)) this.docs = JSON.parse(fs.readFileSync(this.file, 'utf8')).docs ?? [];
        } catch (e) {
            console.error('[DocumentStore] Could not read documents:', e);
            // Keep the unreadable file, so the next save doesn't destroy it
            try { fs.renameSync(this.file, `${this.file}.unreadable`); } catch { /* nothing to keep */ }
        }
    }

    /** Write first, then switch over, so a failed save never leaves the screen and the disk apart. */
    private save(docs: StoredDocument[]): void {
        const tmp = `${this.file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ docs }), { mode: 0o600 });
        fs.renameSync(tmp, this.file);
        this.docs = docs;
        this.index.clear();
    }

    list(): DocumentInfo[] {
        return this.docs.map(({ text, ...rest }) => ({ ...rest, chars: text.length, text: rest.status === 'draft' ? text : undefined }));
    }

    async addFile(filePath: string, agent: Agent): Promise<Result> {
        const name = path.basename(filePath);
        try {
            const text = (await extractText(filePath)).replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
            if (text.length < 40) return { success: false, error: `${name}: no readable text found. If it is a scanned PDF, try a Word or text version.` };
            if (text.length > MAX_DOC_CHARS) return { success: false, error: `${name} is too long. Split it into parts of about 200 pages.` };
            return this.add({ name, kind: 'file', agent, status: 'approved', text });
        } catch (e: any) {
            return { success: false, error: `${name}: ${e?.message || e}` };
        }
    }

    /** Anything the user typed or pasted: a chat, notes, a prompt. */
    addText(title: string, text: string, agent: Agent): Result {
        const body = text.replace(/\r/g, '').trim();
        if (!body) return { success: false, error: 'Paste or type some text first.' };
        if (body.length > MAX_DOC_CHARS) return { success: false, error: 'That text is too long. Split it into parts.' };
        const firstWords = body.replace(/\s+/g, ' ').slice(0, TITLE_CHARS);
        return this.add({ name: title.trim().slice(0, 120) || firstWords, kind: 'text', agent, status: 'approved', text: body });
    }

    textOf(id: string): string {
        return this.docs.find(d => d.id === id)?.text ?? '';
    }

    addDraft(name: string, agent: Agent, text: string, sources: Source[], suggestionsHtml?: string): Result {
        return this.add({ name, kind: 'prep', agent, status: 'draft', text, sources, suggestionsHtml });
    }

    private add(doc: Omit<StoredDocument, 'id' | 'enabled' | 'addedAt'>): Result {
        // Adding the same file again replaces the old copy
        const others = this.docs.filter(d => !(doc.kind === 'file' && d.kind === 'file' && d.name === doc.name && usedBy(d, doc.agent!)));
        if (others.filter(d => usedBy(d, doc.agent!)).length >= MAX_DOCS) return { success: false, error: `${doc.name} was not added. You can keep ${MAX_DOCS} documents here. Remove one first.` };
        this.save([...others, { ...doc, id: randomUUID(), enabled: true, addedAt: new Date().toISOString() }]);
        return { success: true };
    }

    /** The user read the prep notes, maybe changed them, and wants them used. */
    approve(id: string, text: string): Result {
        const body = text.trim();
        if (!body) return { success: false, error: 'The notes are empty.' };
        this.save(this.docs.map(d => d.id === id ? { ...d, text: body.slice(0, MAX_DOC_CHARS), status: 'approved' as const } : d));
        return { success: true };
    }

    setEnabled(id: string, enabled: boolean): void {
        this.save(this.docs.map(d => d.id === id ? { ...d, enabled } : d));
    }

    remove(id: string): void {
        this.save(this.docs.filter(d => d.id !== id));
    }

    private used(agent: Agent): StoredDocument[] {
        return this.docs.filter(d => d.enabled && d.status === 'approved' && usedBy(d, agent));
    }

    /** All documents in full, or '' when they are too long for that. */
    whole(agent: Agent): string {
        const docs = this.used(agent);
        if (docs.reduce((sum, d) => sum + d.text.length, 0) > MAX_WHOLE_CHARS) return '';
        return formatPassages(docs.map(d => ({ docId: d.id, docName: d.name, index: 0, text: d.text })));
    }

    /** The beginning of every document, long ones cut so that each gets a fair share. */
    overview(agent: Agent): string {
        const docs = this.used(agent).sort((a, b) => a.text.length - b.text.length);
        let room = MAX_OVERVIEW_CHARS;
        return formatPassages(docs.map((d, i) => {
            const text = d.text.slice(0, Math.floor(room / (docs.length - i)));
            room -= text.length;
            return { docId: d.id, docName: d.name, index: 0, text: text.length < d.text.length ? `${text}\n[The rest of this document was left out.]` : text };
        }));
    }

    /** Text for the AI message: the parts of the documents that fit the question. */
    getContext(question: string, agent: Agent): string {
        const index = this.index.get(agent) ?? new PassageIndex(this.used(agent));
        this.index.set(agent, index);
        const passages = index.totalChars <= SEND_ALL_CHARS ? index.all() : index.search(question, MAX_CONTEXT_CHARS);
        return formatPassages(passages);
    }
}
