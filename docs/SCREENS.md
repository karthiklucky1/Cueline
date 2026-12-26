# Screens

All screens are React components in `src/`. `src/App.tsx` picks one by the `window` part of the address,
because every Electron window loads the same page.

| Folder | What it shows |
| --- | --- |
| `src/home/` | Home window: start a meeting, past meetings, search, one meeting's page, questions about past meetings, PDF export |
| `src/settings/` | Settings pages, opened inside the home window |
| `src/meeting/` | The window that stays on top during a meeting |
| `src/setup/` | Get Eagle ready, and the same list in Settings ([PERMISSIONS.md](PERMISSIONS.md)) |
| `src/windows/` | Small windows: model picker, quick settings, screenshot area, update notice |
| `src/ui/`, `src/keys/`, `src/models/` | Shared parts: switches, AI text, shortcuts, model names |

## Meeting window

`src/meeting/session.ts` holds everything the window shows as plain data, with no React in it:

- Each question gets a **card**. Answers, shorter versions, summaries and problems are **parts** of the newest card.
- A second main answer starts a card of its own. A new question always brings the newest card forward.
- When a question comes up again, its first card is shown with a note that says so.
- The conversation column joins words of one speaker within 6 seconds into one line. Words from the microphone that
  were never confirmed are removed when the other side's words arrive, because they were the speakers' sound.

`useAnswers.ts` turns messages from the main process into those changes. `useVoiceQuestion.ts` records a question
said aloud between two presses of its shortcut. `tests/screens.test.ts` covers the data part.

## Rules

- The screens load nothing from the internet. `index.html` blocks it. All requests go through the main process.
- Colours are in `src/index.css`, once for dark and once for light. The meeting window is always dark.
- Each small window is exactly as big as its content (`src/ui/useFitWindow.ts`).
