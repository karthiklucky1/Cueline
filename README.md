# Cueline

A desktop interview copilot that listens to the call, spots the question and
shows you short cue lines built from your own resume, job description and real
stories. Built for macOS (Intel and Apple Silicon) and Windows.

> This project is based on Natively, originally developed by Evin John.
> Cueline is a modified version of Natively v2.0.6 and is licensed under
> AGPL-3.0. See [NOTICE.md](NOTICE.md).

## What it does today

- Live transcription of the other side (system audio) and your mic, kept apart
- Answers from the AI provider you choose: Gemini, OpenAI, Claude, Groq, or a
  local model through Ollama
- Answers in two short paragraphs with key words in **bold**
- Your resume and job description as context (local RAG)
- Screenshot of a shared screen or chart, read by a vision model
- Overlay window that can be excluded from screen sharing

## Planned (see the feature spec)

- Auto-detection of questions in chat and on screen, with no key to press
- No repeated answers for rephrased questions
- Fast answer first, checked by a bigger model in the background
- Story bank for "tell me about a time" questions
- Prep mode: research the company and role before the call
- A one-line nudge when you say something that contradicts your notes

## Run it

**On a Mac, the easy way:** clone the repo, then double-click
`Build and Start Cueline.command` in Finder. It checks your tools (asks before
installing Rust), builds the app for your Mac and opens `Cueline.app`.

```bash
git clone https://github.com/karthiklucky1/Cueline.git
```

**By hand:** needs Node.js 20+, and Rust (https://rustup.rs) for the native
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

1. Replace `YOUR_EMAIL@example.com` in `SECURITY.md`, `PRIVACY.md`,
   `CODE_OF_CONDUCT.md` and `electron/db/DatabaseManager.ts`.
2. Publish installers as GitHub Releases on https://github.com/karthiklucky1/Cueline; the app's update
   check looks there.
3. AGPL-3.0 applies: anyone who gets a build from you must be able to get the
   full source, and the license and NOTICE must stay with it.

## Platform notes

- **Windows:** hiding the overlay from screen share needs Windows 10 version
  2004 or later.
- **Linux:** not supported yet. The native module has no system-audio capture
  for Linux (same as upstream Natively), so it doesn't compile there.
- **macOS:** grant Microphone and Screen Recording permission on first run.
  Test screen-share hiding on a real call; recent macOS versions capture
  screens differently and it may not hold.

## License

GNU Affero General Public License v3.0. See [LICENSE](LICENSE) and
[NOTICE.md](NOTICE.md).
