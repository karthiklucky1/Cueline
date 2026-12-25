// Saves a finished meeting and has its name and notes written. The words are saved first, so a
// crash or a failing AI service never loses a meeting; notes that are missing are tried again
// the next time Eagle starts.

import { conversationText, type Speaker } from '../answers/conversation';
import { cleanTitle, parseMeetingNotes } from '../answers/meetingNotes';
import { taskPrompt } from '../answers/prompts';
import { clock, type Meeting, type MeetingStore, type TranscriptLine } from '../storage/MeetingStore';
import type { Talk } from './Talk';

export interface MeetingWriter { write(system: string, message: string): Promise<string> }

const SHORTEST_MS = 1000;
/** Fewer lines than this say too little for notes. */
const FEWEST_LINES = 3;
const TITLE_CHARS = 5000;
const NOTES_CHARS = 100_000;
/** Older meetings keep their words and go without notes. */
const TRY_AGAIN_MS = 7 * 24 * 60 * 60_000;
/** The home screen shows meetings with this name as being written. */
export const BEING_WRITTEN = 'Processing...';

export class MeetingSaver {
    constructor(
        private readonly store: MeetingStore,
        private readonly ai: MeetingWriter,
        /** The list of meetings changed. */
        private readonly changed: () => void,
        /** What the person saved about themselves, to put right what was misheard. */
        private readonly aboutPerson: () => string = () => '',
    ) {}

    /** Resolves when the words are saved. `notes` resolves when the rest is written too. */
    save(talk: Talk, about: { title?: string; calendarEventId?: string }, endedAt: number, id: string): { notes: Promise<void> } {
        const length = endedAt - talk.startedAt;
        if (length < SHORTEST_MS) return { notes: Promise.resolve() };
        this.store.save({
            id,
            title: about.title || BEING_WRITTEN,
            date: new Date(talk.startedAt).toISOString(),
            duration: clock(length),
            summary: '',
            transcript: talk.transcript(),
            usage: talk.uses,
            calendarEventId: about.calendarEventId,
            source: about.calendarEventId ? 'calendar' : 'manual',
            isProcessed: false,
        }, talk.startedAt, length);
        this.changed();
        return { notes: this.write(id) };
    }

    /** Meetings that were cut off by a crash, or that the AI service had no time for. */
    async finishOld(): Promise<void> {
        const recent = this.store.unfinished().filter(m => m.title === BEING_WRITTEN || Date.now() - Date.parse(m.date) < TRY_AGAIN_MS);
        for (const { id } of recent) await this.write(id);
    }

    private async write(id: string): Promise<void> {
        const meeting = this.store.find(id);
        if (!meeting) return;
        const usual = `Meeting at ${new Date(meeting.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
        const lines = meeting.transcript ?? [];
        try {
            if (lines.length < FEWEST_LINES) {
                this.store.finish(id, {});
            } else {
                const text = plainText(lines);
                const notes = parseMeetingNotes(await this.ai.write([taskPrompt('notes'), this.aboutPerson()].filter(Boolean).join('\n\n'), middleOut(text, NOTES_CHARS)));
                if (!notes) throw new Error('The notes came back in a form that could not be read.');
                if (needsName(meeting, usual)) {
                    // A meeting with notes but without a good name is still fine
                    const title = await this.ai.write(taskPrompt('title'), text.slice(0, TITLE_CHARS)).then(cleanTitle, () => null);
                    if (title) this.name(id, usual, title);
                }
                this.store.finish(id, notes);
            }
        } catch (error) {
            console.error('[Meetings] The notes were not written, Eagle tries again at the next start:', error);
        }
        this.name(id, usual, usual);
        this.changed();
    }

    /** Names it, unless the person did that in the meantime. */
    private name(id: string, usual: string, title: string): void {
        const now = this.store.find(id);
        if (now && needsName(now, usual)) this.store.rename(id, title);
    }
}

const needsName = (meeting: Meeting, usual: string) => [BEING_WRITTEN, usual, ''].includes(meeting.title);

function plainText(lines: TranscriptLine[]): string {
    const speaker = (name: string): Speaker => (name === 'user' ? 'me' : name === 'assistant' ? 'eagle' : 'them');
    return conversationText(lines.map(l => ({ speaker: speaker(l.speaker), text: l.text, at: l.timestamp })), Infinity);
}

/** The start and the end of a very long text. */
function middleOut(text: string, most: number): string {
    return text.length <= most ? text : `${text.slice(0, most / 2)}\n[...]\n${text.slice(-most / 2)}`;
}
