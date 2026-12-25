// Connects the chat about past meetings to the saved meetings and the AI.

import type { IpcMainInvokeEvent } from 'electron';
import { AnswerAI, requireText } from '../answers/writer';
import { describeAiError } from '../answers/aiErrors';
import { meetings, type Meeting } from '../storage/meetings';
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
        const meeting = meetings().find(id);
        return meeting && toPast(meeting);
    },
    all: () => {
        const saved = meetings().recent(MAX_MEETINGS).filter(m => m.id !== LEFTOVER_ID);
        return {
            key: JSON.stringify(saved.map(m => [m.id, m.title, m.duration, m.detailedSummary])),
            load: () => saved.map(m => toPast(meetings().find(m.id) ?? m)),
        };
    },
};

type Handle = (channel: string, listener: (event: IpcMainInvokeEvent, ...args: any[]) => Promise<unknown>) => void;
/** `id` is chosen by the window, so a late answer never lands under a newer question. */
type Scope = ({ meetingId: string } | { global: true }) & { id?: string };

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

    handle('rag:query-meeting', (event, { meetingId, query, id }: { meetingId: string; query: string; id?: string }) =>
        stream(event, { meetingId, id }, () => memory.askMeeting(meetingId, query)));
    handle('rag:query-global', (event, { query, id }: { query: string; id?: string }) =>
        stream(event, { global: true, id }, () => memory.askAll(query)));
}
