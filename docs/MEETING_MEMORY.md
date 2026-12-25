# Questions about past meetings

Ask in the chat on a saved meeting, or in the search on the start screen for all
meetings. Code: `electron/memory`. It is our own; no Natively code is left in it.

| File | Job |
| --- | --- |
| `meetingSearch.ts` | Picks the parts of the meetings that fit a question |
| `MeetingMemory.ts` | Asks the AI with those parts |
| `ipc.ts` | Connects the chat windows to the saved meetings |

## How it finds an answer

- **One meeting:** up to 24,000 characters of talk (roughly 25 minutes) is sent whole.
  From a longer meeting the AI gets the notes and the parts that match the question.
- **All meetings:** the AI gets a list of the newest meetings with their notes, and
  the matching parts from up to 300 meetings.
- **During a meeting:** a typed question also gets matching parts from earlier in
  the same meeting, next to the last 100 seconds, the resume and the documents.

The search matches words. If nothing matches, the AI is asked once for other words
the speakers may have used, which also covers a question in another language.

## What changed from the old search

- Meetings are searched directly, so a new meeting can be asked about at once.
- Before, the text of every meeting could be sent to OpenAI or Google after it
  ended, to prepare the search. Now parts are sent only when you ask something.
- Eagle no longer starts Ollama or downloads a model for search by itself, and the
  app is about 50 MB smaller because two bundled models are gone.
- The old search compared meaning for every question. The new one can miss a part
  that says the same thing in very different words when other parts do match.

The old search tables are still in the database but are not used. They go away
with the database rewrite (step 4 in [OWN_CODE_PLAN.md](OWN_CODE_PLAN.md)).
Tests: `tests/memory.test.ts`.
