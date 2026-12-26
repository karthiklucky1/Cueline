# How answers are written

Code: `electron/answers`. This part is our own; no Natively code is left in it.

| File | Job |
| --- | --- |
| `conversation.ts` | Turns the heard conversation into text for the AI |
| `questionGuide.ts` | Says which question to answer, and which answer shape fits it |
| `prompts.ts` | One prompt per task, the same for every AI provider |
| `writer.ts` | Sends a task to the AI and streams the text back |
| `background.ts` | Reads the saved resume, job description and documents |
| `meetingNotes.ts` | Reads the notes and title the AI wrote for a finished meeting |
| `aiErrors.ts` | Turns a provider's error into a message the user can act on |

## What a live answer gets

1. The format of the meeting type, then the resume and job description, or the details of the work meeting. These stay
   the same between questions, so the AI provider can reuse them and start sooner.
2. The user's documents: all of them next to the resume when they are short enough and the service keeps them, else the
   parts that match the question. See [DOCUMENTS.md](DOCUMENTS.md).
3. The last six answers, so the new one is consistent and tells no story twice.
4. The last 12 turns of the conversation. At least 6 are from the other side when
   they said that much.
5. The question to answer now.

## Getting ready before the meeting

Each agent asks on Home when the interview or meeting is. The answer is optional and stays in `settings.json`
(`interviewAt`, `workMeetingAt`). For an interview the card then says "You can train before your interview", and
"Train now" starts a practice interview.

`electron/session/EarlyStart.ts` sends the instructions, the resume or meeting details, and the documents to the AI
service ahead of the first question, every four minutes:

- from 10 minutes before the time until 15 minutes after it, if Eagle is open and that agent is picked;
- during every meeting, so it also works when no time was given, and a long silence doesn't undo it.

| Service | How | What to expect |
| --- | --- | --- |
| Claude | A request that writes nothing (`max_tokens: 0`), with a mark on what to keep | Kept for five minutes after each use |
| ChatGPT | The instructions alone, at most 16 tokens written back | Kept by OpenAI itself, five minutes or longer depending on the model |
| Gemini | The instructions with a one-token reply | Google calls it best effort: it may keep them, with no promise. Needs about 4,096 tokens (2,048 for 2.5); Flash-Lite isn't in Google's list |
| Groq, Ollama, your own service | Not sent ahead | The same answers, without the head start |

Each of these requests costs a little on the user's own key. **How many seconds this saves has not been measured**, as
that needs a real key. Sources, read on 2026-12-26: [OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching),
[Gemini](https://ai.google.dev/gemini-api/docs/caching).

## Good to know

- Only hesitation sounds and stutter are removed from the conversation. Short
  replies such as "yes", names, capitals and numbers stay.
- The question type comes from the rules in `electron/autodetect/questionDetector.ts`.
  The separate language model for this (27 MB) is gone, so nothing waits for it and
  the app is smaller.
- An empty reply or a failed call shows an error. It is never shown as an answer.
- Notes and titles of finished meetings use the first 10,000 and 5,000
  characters of the conversation, as before. Long meetings need a better way.

## Changing it

- Wording or format of a task: edit its text in `prompts.ts`. Meeting types are in
  `electron/meeting/meetingTypes.ts`.
- New task: add its name to `TASKS` and its text to `JOBS`.
- Tests: `tests/answers.test.ts`. They check what is sent, not how good the AI's
  answers are. Use practice mode with a real key for that.

## Notes and practice

- Notes get the saved resume too, only to put right a name or number that was clearly misheard.
- In practice mode the next question waits until you have been quiet for 3 seconds, up to 100 seconds extra.

## How interview answers should sound

The prompt (`LIVE` in `prompts.ts`) asks for speech, not writing: one real detail from the user's background instead of a
list of strengths, sentences that fit in one breath, no fixed pattern, and words instead of symbols. When the
background has no fitting story, the answer says so instead of inventing one.

The tone is relaxed: like telling a teammate about it, still polite, no slang. The first version sounded too
professional in a real practice run, so the prompt now lists the resume phrases to avoid ("my approach is", "I'm
comfortable with") and shows three pairs of stiff and natural answers. The examples have made-up facts, and the prompt
says they are only for the sound.

Length: two paragraphs of about four lines each. The first one is a full answer by itself, the second goes deeper into
the same question. Every sentence has to belong to the question and come from the resume or documents; when there is
little to go on, the answer explains instead of inventing. "Tell me about yourself" walks through the jobs and what was
built there, without a line on why the job appeals. The Short button still gives one or two sentences.

Judge a change by reading answers
aloud from a practice run with a real key; the tests can't tell how an answer sounds.
