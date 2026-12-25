# What Eagle stores, and where

Everything is in the app's data folder on this computer. The folder and file names
are the same as before the rename (see [RENAME.md](RENAME.md)), so older data keeps working.

| File | What | Code |
| --- | --- | --- |
| `cueline.db` | Meetings: title, notes, transcript, answers | `electron/storage/MeetingStore.ts` |
| `credentials.enc` | API keys, chosen models and speech service | `electron/storage/keys.ts` |
| `settings.json` | Settings that aren't secret | `electron/storage/settings.ts` |
| `keybinds.json` | Your own keyboard shortcuts | `electron/shortcuts/` |
| `calendar_tokens.enc` | Google Calendar sign-in | `electron/calendar/GoogleCalendar.ts` |

## Meetings

- Meetings from older versions open as they are. Their tables keep their names and columns.
- The first start removes the old search index from the database. It held a second copy of what
  was said, and search no longer uses it. The meetings themselves are not changed.
- Deleting a meeting also deletes its transcript and answers. "Delete all" also shrinks the file, so the
  text doesn't stay behind in it.
- A new user sees one example meeting that explains Eagle. It isn't added when there are other meetings.

## Keys

- Encrypted with the system's key store: Keychain on a Mac, DPAPI on Windows.
- A system without a key store (some Linux desktops) gets an unencrypted `credentials.enc.json`.
- If the file can't be opened, for example because Keychain access was denied, Eagle
  starts without keys and keeps a copy as `credentials.enc.unreadable`. Before, the next
  save would have overwritten the only copy.

Every file is written next to the old one first and then swapped in, so a crash can't leave half a file.

## Calendar

Needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the environment. Without them, connecting shows a message.
Eagle reads the next 24 hours, and reminds you 2 minutes before a meeting. Being offline no longer signs you out,
and follow-up emails can now use the people invited to the meeting.

## Also in this step

- `electron/ai/ollama.ts` starts Ollama only when a local model is your default or when you open the AI
  settings. Before, it started every time Eagle opened.
- `electron/ai/Pace.ts` keeps requests under each AI service's limit per minute.
- The unused install counter and the `sqlite-vec` and `tree-kill` packages are gone.

## Tests

`tests/storage.test.ts`. A data folder made by the version before this one was also opened with the new code on Linux.
Not tested yet: Keychain on a real Mac, Windows, and signing in to Google Calendar.
