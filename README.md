# Eagle

> Called Cueline until December 2026. What changed and what stayed: [docs/RENAME.md](docs/RENAME.md).

A desktop interview copilot that listens to the call, spots the question and
shows you short cue lines built from your own resume, job description and real
stories. Built for macOS (Intel and Apple Silicon) and Windows.

> This project is based on Natively, originally developed by Evin John.
> Eagle is a modified version of Natively v2.0.6 and is licensed under
> AGPL-3.0. See [NOTICE.md](NOTICE.md).

## What it does today

- **Two agents:** Interview answers as a candidate, from your resume. Work meeting helps in client calls, sales and
  other meetings, from your project documents ([docs/MEETING_TYPES.md](docs/MEETING_TYPES.md)).
- **Ready before it starts:** give the time, and the AI reads everything a few minutes before
- Live transcription of the other side (system audio) and your mic, kept apart
- **Auto-answer:** when the interviewer pauses after a question, an answer
  appears on its own. If they keep talking, it waits. A new
  question is answered also when you are still talking.
- **Chat and screen cues:** "I put it in the chat" or "look at my screen"
  makes Eagle read the chat or screen and answer from it, coding problems
  included.
- **Auto capture:** Eagle finds the Teams, Zoom, Meet, Webex or Slack window by itself
  and answers questions posted in its chat. In work meetings it also answers spoken
  requirements, with a look at your screen ([docs/CHAT_WATCHING.md](docs/CHAT_WATCHING.md)).
- **Get Eagle ready:** all permissions and tests in one place, before the first meeting
  ([docs/PERMISSIONS.md](docs/PERMISSIONS.md)).
- **No repeats:** a rephrased question that was already answered is skipped.
- Short answers that sound spoken, with key words in **bold**, from the AI
  provider you choose (Gemini, OpenAI, Claude, Groq or a local Ollama model)
- Your resume and job description added to every answer: upload a PDF, Word or
  text file, or paste the text with a title. Stored only on your computer
  (Settings > Interviews)
- Answers from your own documents ([docs/DOCUMENTS.md](docs/DOCUMENTS.md)) and web research you approve before a
  meeting ([docs/PREP.md](docs/PREP.md))
- Overlay hidden from screen sharing, with adjustable see-through, a
  click-through mode, and pop-up for new answers without stealing focus

## Live call controls

Open quick settings (the gear on the overlay) and find **Live call**.

| Control | What it does | Shortcut (Mac / Windows) |
| --- | --- | --- |
| Auto-answer | Answer questions without pressing anything | ⌘⌥A / Ctrl+Alt+A |
| Meeting type | Interview, coding, work meeting, presenting or board: changes how answers look ([more](docs/MEETING_TYPES.md)) | |
| Short answer | One or two sentences on the last question | ⌘⌥S / Ctrl+Alt+S |
| Pop up for answers | Show the overlay for a new answer without taking focus | |
| See-through | Make the overlay more or less transparent | ⌘⌥↓ / ⌘⌥↑ (Ctrl+Alt+↓/↑) |
| Click-through | Clicks pass through the overlay to the app behind | ⌘⌥G / Ctrl+Alt+G |
| Auto capture | Watches the meeting window and looks at the screen when a requirement is about it | |
| Capture screen | Takes a picture of the whole screen now and answers what it asks | ⌘⌥C / Ctrl+Alt+C |
| Show / hide | Open or close the overlay | ⌘B / Ctrl+B |
| Practice interview | Your computer reads 9 interview questions aloud so you can test everything alone. Ends with a report (Copy report, also saved as practice-report.txt next to eagle.log) | |

## Planned (see [docs/ROADMAP.md](docs/ROADMAP.md))

- Fast answer first, checked by a bigger model in the background
- Story bank for "tell me about a time" questions
- A one-line nudge when you say something that contradicts your notes

## Run it

**On a Mac, the easy way:** clone the repo, then double-click one of these in
Finder. Both get the latest code first and download the ready-made audio
module that GitHub built for it, so you don't need Rust or Xcode.

- `Start Eagle (dev).command` runs Eagle straight from the code. Use it
  while features are changing: updating takes seconds.
- `Build and Start Eagle.command` builds `Eagle.app` for your Mac and
  opens it. Use it for the copy you take into real interviews.

```bash
git clone https://github.com/karthiklucky1/Cueline.git
```

**By hand:** needs Node.js 22+, and Rust (https://rustup.rs) for the native
audio module.

```bash
npm install
npm run build:native
npm start
```

Build installers:

```bash
npm run dist        # macOS .dmg/.zip, Windows .exe
```

Build each platform on that platform: macOS builds on a Mac, Windows builds on
Windows.

## Before you share builds

1. Releases are built by GitHub Actions: push a tag such as `v0.1.0` and the
   Release workflow builds the macOS and Windows installers and attaches them
   to a GitHub Release. The app's update check looks there.
2. AGPL-3.0 applies: anyone who gets a build from you must be able to get the
   full source, and the license and NOTICE must stay with it.

## Platform notes

- **Windows:** hiding the overlay from screen share needs Windows 10 version
  2004 or later.
- **Linux:** not supported yet. The native module has no system-audio capture
  for Linux, so it doesn't compile there.
- **macOS:** allow Microphone and System Audio Recording when asked. Screen Recording is for Auto capture and screenshots.
  Test screen-share hiding on a real call; recent macOS versions capture
  screens differently and it may not hold.

## License

GNU Affero General Public License v3.0. See [LICENSE](LICENSE) and
[NOTICE.md](NOTICE.md). How Natively's code was replaced:
[docs/OWN_CODE_PLAN.md](docs/OWN_CODE_PLAN.md).

How the app works inside: [docs/APP_SHELL.md](docs/APP_SHELL.md). What it is built with:
[docs/TECHNOLOGY.md](docs/TECHNOLOGY.md). What is tested and what to try by hand: [docs/TESTING.md](docs/TESTING.md).
