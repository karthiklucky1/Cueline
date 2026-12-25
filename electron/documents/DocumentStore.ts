// Documents used in answers, next to the resume and job description: files the user adds,
// and prep notes they approved. Stored only on this computer. See docs/DOCUMENTS.md.

import { app } from 'electron';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { extractText } from '../profile/ProfileStore';
import { PassageIndex, formatPassages } from './search';

const MAX_DOC_CHARS = 500_000;
const MAX_DOCS = 30;
/** Up to this size everything is sent; above it, only the parts that fit the question. */
const SEND_ALL_CHARS = 6000;
const MAX_CONTEXT_CHARS = 6000;

export interface Source {
    title: string;
    url: string;
}

export interface StoredDocument {
    id: string;
    name: string;
    kind: 'file' | 'prep';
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

export type Result = { success: boolean; error?: string };

export class DocumentStore {
    private static instance: DocumentStore | null = null;
    private docs: StoredDocument[] = [];
    private index: PassageIndex | null = null;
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
        this.index = null;
    }

    list(): DocumentInfo[] {
        return this.docs.map(({ text, ...rest }) => ({ ...rest, chars: text.length, text: rest.status === 'draft' ? text : undefined }));
    }

    async addFile(filePath: string): Promise<Result> {
        const name = path.basename(filePath);
        try {
            const text = (await extractText(filePath)).replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
            if (text.length < 40) return { success: false, error: `${name}: no readable text found. If it is a scanned PDF, try a Word or text version.` };
            if (text.length > MAX_DOC_CHARS) return { success: false, error: `${name} is too long. Split it into parts of about 200 pages.` };
            return this.add({ name, kind: 'file', status: 'approved', text });
        } catch (e: any) {
            return { success: false, error: `${name}: ${e?.message || e}` };
        }
    }

    addDraft(name: string, text: string, sources: Source[], suggestionsHtml?: string): Result {
        return this.add({ name, kind: 'prep', status: 'draft', text, sources, suggestionsHtml });
    }

    private add(doc: Omit<StoredDocument, 'id' | 'enabled' | 'addedAt'>): Result {
        // Adding the same file again replaces the old copy
        const others = this.docs.filter(d => !(doc.kind === 'file' && d.kind === 'file' && d.name === doc.name));
        if (others.length >= MAX_DOCS) return { success: false, error: `You can keep ${MAX_DOCS} documents. Remove one first.` };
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

    /** Text for the AI message: the parts of the documents that fit the question. */
    getContext(question: string): string {
        if (!this.index) this.index = new PassageIndex(this.docs.filter(d => d.enabled && d.status === 'approved'));
        const passages = this.index.totalChars <= SEND_ALL_CHARS ? this.index.all() : this.index.search(question, MAX_CONTEXT_CHARS);
        return formatPassages(passages);
    }
}
