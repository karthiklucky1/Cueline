# App shell

The part that starts Eagle and holds the others together.

| Place | Job |
| --- | --- |
| `electron/main.ts` | Starts everything and connects the parts |
| `electron/api.ts` | Every call a screen can make (`Calls`) and every message it can get (`News`), with types |
| `electron/ipc.ts`, `electron/preload.ts` | Carry those calls and messages |
| `electron/session/` | One meeting, from start to saved notes |
| `electron/windows/` | Home window, meeting window, small windows, screenshots |
| `electron/app/` | Log, theme, updates, hiding, calls about keys and services |

## A meeting

1. `Meeting.ts` starts the sound and speech services and passes on what was heard.
2. `Talk.ts` keeps what was said and answered.
3. `Answers.ts` asks the AI. Only the newest request may write on the screen.
4. `spokenRequest.ts` notices when you say things like "make it shorter".
5. `saveMeeting.ts` saves the words first, then asks the AI for notes and a title. If that fails, for example
   offline, it tries again at the next start, for up to 7 days.

Quitting during a meeting saves it too.

## Adding a call

Add it to `Calls` in `api.ts`, answer it with `handle('name', ...)`, and add the name to the list in `preload.ts`.
The type check fails when one of them is missing. Screens use it as `window.electronAPI.name(...)`.

## Hiding

"Hide from screen share" protects every window and hides the Dock or tray icon. It can't protect what the system draws
itself: hints on buttons (`title`), native lists (`<select>`), file dialogs and the menu bar. So the screens use no `title`
and no `<select>` (`src/ui/Choice.tsx` instead, checked by a test). Don't open a file dialog while sharing.

Eagle always shows its own name and icon. It used to have an option to look like Terminal, System Settings or Activity
Monitor. That was removed in December 2026: posing as an Apple app is misleading, and could cost the developer account
that signs Eagle. An old saved choice is ignored.

The Mac build used to name Eagle's helper processes "CoreServices Helper", like a part of macOS, for everyone. That
is gone: they are now called "Eagle Helper".

Tests: `tests/session.test.ts`.
