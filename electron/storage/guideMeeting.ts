// The example meeting a new user sees first. Its notes explain how to use Eagle.

import type { Meeting } from './MeetingStore';

const NOTES = `# Start here

1. Open **Settings** and add a key for one AI service, for example Gemini, OpenAI, Claude or Groq.
2. Pick a speech-to-text service there and add its key. Press **Test** to check it.
3. On a Mac, allow Microphone and Screen Recording when asked. Eagle needs them to hear the call.
4. Press **Start** before your meeting. A small window stays on top of your meeting app.

# During a meeting

- When the other side finishes a question, Eagle can answer on its own. Turn that on or off with **Ctrl+Alt+A** (Mac: Cmd+Option+A).
- **Answer now** answers the latest question.
- **Short** gives one or two sentences you can say right away.
- **Type** lets you ask something yourself.

| Shortcut | What it does |
| --- | --- |
| Ctrl/Cmd + B | Show or hide Eagle |
| Ctrl/Cmd + H | Take a screenshot |
| Ctrl/Cmd + Shift + H | Take a screenshot of one area |
| Ctrl + Alt + S, Cmd + Option + S | Short answer |
| Ctrl + Alt + G, Cmd + Option + G | Click through the window |

You can change all of them in Settings.

# Better answers

- Add your resume and the job description, so answers use your real experience.
- Add documents, and Eagle answers from them.
- Choose the meeting type: interview, coding, presentation or board meeting. The answers change their form.

# Afterwards

Every meeting is saved here with a title, notes, the transcript and the answers you got. You can search your meetings and ask questions about them. They are stored on this computer.`;

export function guideMeeting(now: Date): Meeting {
    return {
        id: 'demo-meeting',
        title: 'How to use Eagle',
        date: now.toISOString(),
        duration: '5:00',
        summary: 'A short guide to Eagle.',
        detailedSummary: { overview: NOTES, actionItems: [], keyPoints: [] },
        transcript: [
            { speaker: 'interviewer', text: 'This is what a transcript looks like. My words are on this side.', timestamp: 0 },
            { speaker: 'user', text: 'And mine are on this one.', timestamp: 6000 },
            { speaker: 'interviewer', text: 'What can Eagle do while we talk?', timestamp: 12000 },
        ],
        usage: [{
            type: 'assist',
            timestamp: 15000,
            question: 'What can Eagle do while we talk?',
            answer: 'It listens to both sides, notices questions and suggests what you could say.',
        }],
        isProcessed: true,
    };
}
