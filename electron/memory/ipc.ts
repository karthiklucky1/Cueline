// Connects the chat about past meetings to the saved meetings and the AI.

import type { IpcMainInvokeEvent } from 'electron';
import { AnswerAI, requireText } from '../answers/writer';
import { describeAiError } from '../answers/aiErrors';
import { DatabaseManager, Meeting } from '../db/DatabaseManager';
import { MeetingMemory, MeetingSource } from './MeetingMemory';
import { PastMeeting } from './meetingSearch';

const MAX_MEETINGS = 300;
/** Older versions kept the running meeting under this id, and a crash could leave it behind. */
const LEFTOVER_ID = 'live-meeting-current';

function toPast(meeting: Meeting): PastMeeting {
    return {
        id: meeting.id,
        title: meeting.title,
        date: meeting.date,
        overview: meeting.detailedSummary?.overview || meeting.summary || undefined,
        keyPoints: meeting.detailedSummary?.keyPoints,
        actionItems: meeting.detailedSummary?.actionItems,
        lines: meeting.transcript ?? [],
    };
}

const savedMeetings: MeetingSource = {
    get: id => {
        const meeting = DatabaseManager.getInstance().getMeetingDetails(id);
        return meeting && toPast(meeting);
    },
    all: () => {
        const db = DatabaseManager.getInstance();
        const meetings = db.getRecentMeetings(MAX_MEETINGS).filter(m => m.id !== LEFTOVER_ID);
        return {
            key: JSON.stringify(meetings.map(m => [m.id, m.title, m.duration, m.detailedSummary])),
            load: () => meetings.map(m => toPast(db.getMeetingDetails(m.id) ?? m)),
        };
    },
};

type Handle = (channel: string, listener: (event: IpcMainInvokeEvent, ...args: any[]) => Promise<unknown>) => void;
type Scope = { meetingId: string } | { global: true };

export function registerMeetingMemory(handle: Handle, ai: AnswerAI): void {
    const memory = new MeetingMemory(savedMeetings, ai);

    /** Streams to the window that asked. `fallback` tells it to use the normal chat instead. */
    const stream = async (event: IpcMainInvokeEvent, scope: Scope, ask: () => ReturnType<MeetingMemory['askAll']>) => {
        const send = (what: string, extra: object = {}) => {
            if (!event.sender.isDestroyed()) event.sender.send(`rag:stream-${what}`, { ...scope, ...extra });
        };
        try {
            const answer = await ask();
            if (!answer) return { fallback: true };
            let text = '';
            for await (const chunk of answer) {
                if (event.sender.isDestroyed()) break;
                text += chunk;
                send('chunk', { chunk });
            }
            requireText(text);
            send('complete');
            return { success: true };
        } catch (e) {
            console.error('[Memory] Question failed:', e);
            const error = describeAiError(e);
            send('error', { error });
            return { success: false, error };
        }
    };

    handle('rag:query-meeting', (event, { meetingId, query }: { meetingId: string; query: string }) =>
        stream(event, { meetingId }, () => memory.askMeeting(meetingId, query)));
    handle('rag:query-global', (event, { query }: { query: string }) =>
        stream(event, { global: true }, () => memory.askAll(query)));
}
