# What Eagle is built with

Add a line here in the same change that adds or removes a technology.

## The app

| Technology | What Eagle uses it for |
| --- | --- |
| Electron 33 | One app for Mac and Windows: windows, shortcuts, permissions, hiding from screen share |
| TypeScript | All code except the sound module |
| React 18, Vite, Tailwind CSS | The screens |
| lucide-react | Icons |
| react-markdown, remark-gfm, KaTeX, react-syntax-highlighter | Answers with lists, tables, formulas and code |
| Rust with napi-rs (`native-module`) | Records the other side's sound and the microphone |
| cidre (Mac), wasapi (Windows), cpal, ringbuf, webrtc-vad | System sound on each system, the microphone, a buffer, and noticing when someone speaks |
| SQLite through better-sqlite3 | Meetings and transcripts on this computer |
| Electron safeStorage | Encrypts API keys with the system's key store |
| sharp | Makes screenshots small enough to send |
| pdf-parse, mammoth | Reads PDF and Word files |
| jsPDF | Saves a meeting as PDF |
| electron-updater, electron-builder | Update check and installers |

## Services, each with the user's own key

| Service | Library or protocol | For |
| --- | --- | --- |
| Claude | `@anthropic-ai/sdk` | Answers, notes, web research |
| ChatGPT | `openai` | The same |
| Gemini | `@google/genai` | The same |
| Groq | `openai`, with Groq's address | Fast answers |
| Ollama | HTTP on this computer | Answers without the cloud |
| Your own service | A curl command (`@bany/curl-to-json`) | Answers |
| Deepgram and other speech services | WebSocket (`ws`), HTTP, `@google-cloud/speech` | Speech to text ([SPEECH.md](SPEECH.md)) |
| Google Calendar | HTTP | The next meeting |

## Methods

| Where | Method |
| --- | --- |
| Finding the right part of a document | Passages of about 900 characters ranked with BM25 (keyword match), on this computer ([DOCUMENTS.md](DOCUMENTS.md)) |
| Answers that start sooner | Prompt caching: the service keeps what it already read ([ANSWERS.md](ANSWERS.md#getting-ready-before-the-meeting)) |
| Noticing a question | Rules, no AI call (`electron/autodetect/questionDetector.ts`) |
| Finding the meeting | Window titles from Electron's `desktopCapturer`; it also takes the pictures of one window or the screen |
| Noticing a chat message | Counting changed pixels in a small picture, block by block, without the parts that keep moving ([CHAT_WATCHING.md](CHAT_WATCHING.md)) |
| Noticing a requirement | Rules, no AI call (`isRequirement`) |
| Permissions | Electron's `systemPreferences`; the sound test plays a sentence with the browser's `speechSynthesis` ([PERMISSIONS.md](PERMISSIONS.md)) |
| Putting misheard words right | Comparing them with the answer on screen ([SPEECH.md](SPEECH.md)) |

## Building and testing

| Technology | For |
| --- | --- |
| GitHub Actions | Tests and installers for Mac (Intel and Apple chips) and Windows |
| node:test | Automatic tests, `npm test` |
| Playwright | Drives the app by hand-written scripts while developing; not part of the app or the repository |
