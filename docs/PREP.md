# Prep mode

Settings → Profile Intelligence → **Prep**.

1. Type a topic, such as a company and its recent news.
2. Eagle researches it on the web and shows notes with their sources.
3. Read them, change what you like, then choose **Approve and use** or **Discard**.

Approved notes work like any other document (see [DOCUMENTS.md](DOCUMENTS.md)).
Notes that are not approved are never used in answers.

The notes are written for the meeting type picked in quick settings.

## What it needs

An API key for Claude, OpenAI or Gemini, since their APIs can search the web.
The provider picked in Settings goes first; if it fails, the next one with a key
is tried. Groq and local Ollama models can't do this. Providers may charge for
searches on top of normal use.

Only the topic and the meeting type are sent, not your resume or documents.

Code: `electron/prep/webResearch.ts` and `electron/documents/ipc.ts`. Tests:
`tests/prep.test.ts`, which use fake providers.
