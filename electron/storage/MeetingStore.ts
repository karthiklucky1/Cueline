// Saved meetings, in SQLite. The three meeting tables keep the names and columns they had
// before, so meetings from older versions open without being copied. See docs/STORAGE.md.

export interface TranscriptLine {
    speaker: string;
    text: string;
    timestamp: number;
}

export interface MeetingUse {
    type: 'assist' | 'followup' | 'chat' | 'followup_questions';
    timestamp: number;
    question?: string;
    answer?: string | string[];
    items?: string[];
}

export interface Notes {
    overview?: string;
    actionItems: string[];
    keyPoints: string[];
    actionItemsTitle?: string;
    keyPointsTitle?: string;
}

export interface Meeting {
    id: string;
    title: string;
    /** When it started, ISO format. Older versions stored when it ended. */
    date: string;
    /** Minutes and seconds, like 4:05. */
    duration: string;
    summary: string;
    detailedSummary?: Notes;
    transcript?: TranscriptLine[];
    usage?: MeetingUse[];
    calendarEventId?: string;
    source?: 'manual' | 'calendar';
    /** False until title and notes are written. */
    isProcessed?: boolean;
}

/** The part of a SQLite connection used here (better-sqlite3 in the app, node:sqlite in tests). */
export interface Sql {
    exec(sql: string): unknown;
    prepare(sql: string): {
        run(...values: any[]): { changes: number | bigint };
        get(...values: any[]): any;
        all(...values: any[]): any[];
    };
}

const VERSION = 10;

const TABLES = `
CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY, title TEXT, start_time INTEGER, duration_ms INTEGER, summary_json TEXT,
    created_at TEXT, calendar_event_id TEXT, source TEXT, is_processed INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS transcripts (
    id INTEGER PRIMARY KEY, speaker TEXT, content TEXT, timestamp_ms INTEGER,
    meeting_id TEXT REFERENCES meetings(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS ai_interactions (
    id INTEGER PRIMARY KEY, type TEXT, timestamp INTEGER, user_query TEXT, ai_response TEXT, metadata_json TEXT,
    meeting_id TEXT REFERENCES meetings(id) ON DELETE CASCADE
);`;

/** Columns that the oldest databases don't have. */
const LATER_COLUMNS = { calendar_event_id: 'TEXT', source: 'TEXT', is_processed: 'INTEGER DEFAULT 1' };

/** Tables of the old search index and of features that are gone. */
const UNUSED = ['embedding_queue', 'chunk_summaries', 'chunks', 'app_state', 'user_profile', 'resume_nodes'];

function parse(json: string | null, fallback: any): any {
    if (!json) return fallback;
    try { return JSON.parse(json) ?? fallback; } catch { return fallback; }
}

export function clock(ms: number): string {
    const total = Math.max(0, Math.floor((ms || 0) / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function toMeeting(row: any): Meeting {
    const summary = parse(row.summary_json, {});
    return {
        id: row.id,
        title: row.title ?? '',
        date: row.created_at,
        duration: clock(row.duration_ms),
        summary: summary.legacySummary ?? '',
        detailedSummary: summary.detailedSummary,
        calendarEventId: row.calendar_event_id ?? undefined,
        source: row.source ?? 'manual',
        isProcessed: row.is_processed !== 0,
        transcript: [],
        usage: [],
    };
}

export class MeetingStore {
    constructor(private readonly db: Sql) {
        db.exec('PRAGMA foreign_keys = ON');
        this.prepare();
    }

    /** Saves a meeting, replacing an earlier version of it. */
    save(meeting: Meeting, startedAt: number, lengthMs: number): void {
        this.together(() => {
            this.remove(meeting.id);
            this.db.prepare(`INSERT INTO meetings
                (id, title, start_time, duration_ms, summary_json, created_at, calendar_event_id, source, is_processed)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
                meeting.id, meeting.title, startedAt, lengthMs,
                JSON.stringify({ legacySummary: meeting.summary, detailedSummary: meeting.detailedSummary }),
                meeting.date, meeting.calendarEventId ?? null, meeting.source ?? 'manual', meeting.isProcessed ? 1 : 0,
            );
            const line = this.db.prepare('INSERT INTO transcripts (meeting_id, speaker, content, timestamp_ms) VALUES (?, ?, ?, ?)');
            for (const { speaker, text, timestamp } of meeting.transcript ?? []) line.run(meeting.id, speaker, text, timestamp);
            const use = this.db.prepare('INSERT INTO ai_interactions (meeting_id, type, timestamp, user_query, ai_response, metadata_json) VALUES (?, ?, ?, ?, ?, ?)');
            for (const { type, timestamp, question, answer, items } of meeting.usage ?? []) {
                const list = items ?? (Array.isArray(answer) ? answer : null);
                use.run(meeting.id, type, timestamp, question ?? null, Array.isArray(answer) ? null : answer ?? null, list && JSON.stringify(list));
            }
        });
    }

    /** One meeting with everything in it. */
    find(id: string): Meeting | null {
        const row = this.db.prepare('SELECT * FROM meetings WHERE id = ?').get(id);
        if (!row) return null;
        const lines = this.db.prepare('SELECT * FROM transcripts WHERE meeting_id = ? ORDER BY timestamp_ms, id').all(id);
        const uses = this.db.prepare('SELECT * FROM ai_interactions WHERE meeting_id = ? ORDER BY timestamp, id').all(id);
        return {
            ...toMeeting(row),
            transcript: lines.map(l => ({ speaker: l.speaker, text: l.content, timestamp: l.timestamp_ms })),
            usage: uses.map(u => {
                const list = parse(u.metadata_json, null);
                return {
                    type: u.type,
                    timestamp: u.timestamp,
                    question: u.user_query ?? undefined,
                    answer: u.ai_response ?? undefined,
                    items: Array.isArray(list) ? list : undefined,
                };
            }),
        };
    }

    /** Newest first, without transcripts. */
    recent(limit: number): Meeting[] {
        return this.db.prepare('SELECT * FROM meetings ORDER BY created_at DESC LIMIT ?').all(limit).map(toMeeting);
    }

    /** Meetings whose title and notes were never written, for example after a crash. */
    unfinished(): Meeting[] {
        return this.db.prepare('SELECT * FROM meetings WHERE is_processed = 0 ORDER BY created_at DESC').all().map(toMeeting);
    }

    rename(id: string, title: string): boolean {
        return this.changed('UPDATE meetings SET title = ? WHERE id = ?', title, id);
    }

    /** Changes only the parts of the notes that are given. */
    editNotes(id: string, changes: Partial<Notes>): boolean {
        const row = this.db.prepare('SELECT summary_json FROM meetings WHERE id = ?').get(id);
        if (!row) return false;
        const summary = parse(row.summary_json, {});
        summary.detailedSummary = { ...summary.detailedSummary, ...changes };
        return this.changed('UPDATE meetings SET summary_json = ? WHERE id = ?', JSON.stringify(summary), id);
    }

    /** The notes are written. Notes the person typed in the meantime stay. */
    finish(id: string, notes: Partial<Notes>): void {
        const typed = parse(this.db.prepare('SELECT summary_json FROM meetings WHERE id = ?').get(id)?.summary_json ?? null, {}).detailedSummary;
        this.editNotes(id, { keyPoints: [], actionItems: [], ...notes, ...typed });
        this.changed('UPDATE meetings SET is_processed = 1 WHERE id = ?', id);
    }

    /** Also removes its transcript and answers. */
    remove(id: string): boolean {
        return this.changed('DELETE FROM meetings WHERE id = ?', id);
    }

    clear(): void {
        this.together(() => this.db.exec('DELETE FROM ai_interactions; DELETE FROM transcripts; DELETE FROM meetings'));
        this.shrink(); // so the text is gone from the file too
    }

    private changed(sql: string, ...values: unknown[]): boolean {
        return Number(this.db.prepare(sql).run(...values).changes) > 0;
    }

    /** All of it or none of it. */
    private together(work: () => void): void {
        this.db.exec('BEGIN');
        try {
            work();
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }

    private prepare(): void {
        const version = Number(this.db.prepare('PRAGMA user_version').get().user_version);
        if (version >= VERSION) return;
        this.db.exec(TABLES);
        const columns = new Set(this.db.prepare('PRAGMA table_info(meetings)').all().map(c => c.name));
        for (const [name, type] of Object.entries(LATER_COLUMNS)) {
            if (!columns.has(name)) this.db.exec(`ALTER TABLE meetings ADD COLUMN ${name} ${type}`);
        }
        this.db.exec(`CREATE INDEX IF NOT EXISTS idx_transcripts_meeting ON transcripts(meeting_id);
                      CREATE INDEX IF NOT EXISTS idx_ai_interactions_meeting ON ai_interactions(meeting_id, timestamp)`);
        if (version > 0) this.dropOldIndex();
        this.db.exec(`PRAGMA user_version = ${VERSION}`);
    }

    /** The old search index held a second copy of what was said. Search doesn't use it any more. */
    private dropOldIndex(): void {
        const tables = this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all();
        for (const { name } of tables) {
            if (!UNUSED.includes(name) && !/^vec_(chunks|summaries)/.test(name)) continue;
            try {
                this.db.exec(`DROP TABLE "${name}"`);
            } catch (error) {
                console.warn(`[Meetings] Old table ${name} stays:`, error);
            }
        }
        this.shrink();
    }

    private shrink(): void {
        try { this.db.exec('VACUUM'); } catch (error) { console.warn('[Meetings] Could not shrink the database:', error); }
    }
}
