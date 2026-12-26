# Answers from documents

Each agent has its own documents: Settings > **Interviews** and Settings > **Work meetings**, or **What Eagle knows** on Home.

- **Add files:** PDF, Word, text or Markdown, several at once.
- **Paste text:** anything from anywhere, such as a chat, an email, a prompt or notes. The title is optional.
- **Click a name** to see the text Eagle read. Resume and job description have a View button for that.
- Turn the switch off to keep a document but leave it out of answers.
- Adding a file with the same name replaces the old copy.
- Limits: 6 documents for each agent, 500,000 characters each. The resume and job description don't count. Scanned PDFs
  have no text to read.
- Documents from before there were two agents are marked **Both agents** and count for both. Nothing is deleted when there
  are more than 6; new ones can be added once there is room.

## How the answer gets them

| Case | What is sent |
| --- | --- |
| Up to 60,000 characters in total (about 30 pages), with Claude, ChatGPT or Gemini | Every document in full, next to the resume, and [ahead of the first question](ANSWERS.md#getting-ready-before-the-meeting) |
| More than that, or Groq, Ollama or your own service | The parts that fit the question, up to 6,000 characters |

For the second case each document is split into passages of about 900 characters. The search index is built when the
meeting starts, or before it when the time is known. Measured here on Linux with six made-up documents: 60,000 characters each takes
27 ms to index and 0.4 ms to search; 500,000 characters each takes 175 ms and 3 ms. So looking things up is not what
makes an answer wait; the AI service is.

The search matches words, not meaning: "refunds" finds "refund", but "money back" does not. It also doesn't match across
languages, so a Telugu question won't find an English passage by its Telugu words.

If the picked service fails and Groq takes over, it gets the same long request, which a free Groq account may refuse.

## Privacy

Documents stay on this computer, in `eagle-documents.json` in the settings folder. What is sent goes to the AI service you
chose. See [PRIVACY.md](../PRIVACY.md).

Code: `electron/documents`, `src/settings/Documents.tsx`. Tests: `tests/documents.test.ts`, `tests/answers.test.ts`.
