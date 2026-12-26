// Finds what was said in past meetings, for questions about them. Runs on this computer with
// word search, so nothing is sent anywhere until there is a question. Pure code, unit tested.
// See docs/MEETING_MEMORY.md.

import { Turn, conversationText } from '../answers/conversation';
import { Passage, PassageIndex } from '../documents/search';

export interface PastMeeting {
    id: string;
    title: string;
    /** ISO date. */
    date: string;
    overview?: string;
    keyPoints?: string[];
    actionItems?: string[];
    lines: Array<{ speaker: string; text: string; timestamp: number }>;
}

/** A meeting up to this size is sent whole; from a longer one only the parts that fit. */
const WHOLE_MEETING_CHARS = 24_000;
const PARTS_CHARS = 16_000;
const MEETING_LIST_CHARS = 8_000;
const SO_FAR_CHARS = 8_000;
const REAL_ANSWER_CHARS = 40;

/** One line per turn, as Them, Me or Eagle, with an empty line between turns. */
export function spokenText(lines: PastMeeting['lines']): string {
    const turns: Turn[] = lines.map(l => ({
        speaker: l.speaker === 'user' ? 'me' : l.speaker === 'assistant' ? 'eagle' : 'them',
        text: l.text,
        at: l.timestamp,
    }));
    return conversationText(turns, Infinity).replace(/\n/g, '\n\n');
}

function heading(meeting: PastMeeting): string {
    return `${meeting.title} (${meeting.date.slice(0, 10)})`;
}

function notes(meeting: PastMeeting): string {
    return [
        meeting.overview,
        meeting.keyPoints?.length ? `Key points: ${meeting.keyPoints.join('; ')}` : '',
        meeting.actionItems?.length ? `Action items: ${meeting.actionItems.join('; ')}` : '',
    ].filter(Boolean).join('\n');
}

/** Everything the AI needs for a question about one meeting. Null when nothing was recorded. */
export function aboutOneMeeting(meeting: PastMeeting, words: string): { text: string; complete: boolean } | null {
    const spoken = spokenText(meeting.lines);
    if (!spoken) return null;
    const top = [`MEETING: ${heading(meeting)}`, notes(meeting) && `NOTES:\n${notes(meeting)}`].filter(Boolean).join('\n\n');
    if (spoken.length <= WHOLE_MEETING_CHARS) return { text: `${top}\n\nWHAT WAS SAID:\n${spoken}`, complete: true };

    const index = new PassageIndex([{ id: meeting.id, name: '', text: spoken }]);
    const found = index.search(words, PARTS_CHARS);
    const all = index.all();
    // Nothing fits the words: the start and the end say the most about a meeting
    const parts = found.length ? found : [...all.slice(0, 6), ...all.slice(-6)];
    return { text: `${top}\n\nPARTS OF WHAT WAS SAID:\n${joinParts(parts)}`, complete: found.length > 0 };
}

/** Parts of the running meeting that fit the question, or '' when none do. */
export function earlierInMeeting(lines: PastMeeting['lines'], question: string, maxChars = 4000): string {
    const spoken = spokenText(lines);
    if (!spoken) return '';
    const found = new PassageIndex([{ id: 'now', name: '', text: spoken }]).search(question, maxChars);
    return found.length ? `EARLIER IN THIS CONVERSATION (parts that may fit the question):\n${joinParts(found)}` : '';
}

/**
 * What the next answer has to fit, from before the last minutes: the whole talk while it is short, later what the user
 * said themselves and the parts that fit the question.
 */
export function meetingSoFar(lines: PastMeeting['lines'], question: string): string {
    const all = spokenText(lines).replace(/\n\n/g, '\n');
    if (all.length <= SO_FAR_CHARS) return all;
    const mine: string[] = [];
    let used = 0;
    for (const line of spokenText(lines.filter(l => l.speaker === 'user')).split('\n\n').reverse()) {
        if (line.length < REAL_ANSWER_CHARS) continue; // "yeah, sure"
        used += line.length;
        if (used > SO_FAR_CHARS / 2) break;
        mine.unshift(line);
    }
    return [...mine, earlierInMeeting(lines, question, SO_FAR_CHARS / 2)].filter(Boolean).join('\n');
}

function joinParts(parts: Passage[]): string {
    return parts.map(p => p.text).join('\n[...]\n');
}

/** All meetings together. Build it once and again when the meetings change. */
export class MeetingIndex {
    private readonly index: PassageIndex;

    /** Newest meeting first. */
    constructor(private readonly meetings: PastMeeting[]) {
        this.index = new PassageIndex(meetings.map(m => ({
            id: m.id, name: heading(m), text: [notes(m), spokenText(m.lines)].filter(Boolean).join('\n\n'),
        })));
    }

    /** Parts from any meeting that fit, each under its meeting's name. '' when none do. */
    search(words: string): string {
        const text: string[] = [];
        let last = '';
        for (const part of this.index.search(words, PARTS_CHARS)) {
            text.push(part.docId === last ? '[...]' : `## ${part.docName}`, part.text);
            last = part.docId;
        }
        return text.join('\n');
    }

    /** The newest meetings with their notes, for questions like "what did I promise this week?" */
    list(): string {
        const rows: string[] = [];
        let used = 0;
        for (const m of this.meetings) {
            const about = notes(m).replace(/\n/g, ' ');
            const row = `- ${heading(m)}${about ? `: ${about.length > 600 ? `${about.slice(0, 597)}...` : about}` : ''}`;
            if (used + row.length > MEETING_LIST_CHARS) break;
            rows.push(row);
            used += row.length;
        }
        return rows.join('\n');
    }
}
