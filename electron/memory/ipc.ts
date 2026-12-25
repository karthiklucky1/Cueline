// Connects the chat about past meetings to the saved meetings and the AI.

import { AnswerAI, requireText } from '../answers/writer';
import { describeAiError } from '../answers/aiErrors';
import { taskPrompt } from '../answers/prompts';
import { handle, tell } from '../ipc';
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

export function registerMeetingMemory(ai: AnswerAI): void {
    const memory = new MeetingMemory(savedMeetings, ai);

    handle('askPast', async (id, question, meetingId) => {
        try {
            const found = await (meetingId ? memory.askMeeting(meetingId, question) : memory.askAll(question));
            // Nothing saved to look in: answer it like any other question
            const pieces = found ?? ai.streamChat(`QUESTION:\n${question}`, undefined, undefined, taskPrompt('question'));
            let answer = '';
            for await (const piece of pieces) {
                answer += piece;
                tell('pastAnswer', { id, piece });
            }
            return { answer: requireText(answer) };
        } catch (error) {
            console.error('[Memory] Question failed:', error);
            return { error: describeAiError(error) };
        }
    });
}
