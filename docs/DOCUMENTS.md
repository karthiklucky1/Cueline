# Answers from documents

Settings → Profile Intelligence → **Documents**. Add PDF, Word, text or Markdown
files. Answers then use them along with your resume and job description, both
for live questions and for questions you type.

- Untick **Use** to keep a file but leave it out of answers.
- Adding a file with the same name replaces the old copy.
- Limits: 30 documents, 500,000 characters each. Scanned PDFs have no text to read.

## How it finds the right part

If your documents are short (6,000 characters in total), all of the text is
sent with each question. Otherwise each document is split into passages of about
900 characters, and the passages whose words best match the question are sent,
up to 6,000 characters.

The search runs on your computer and adds no waiting time. It matches words, not
meaning: "refunds" finds "refund", but "money back" does not. It also doesn't
match across languages, so a Telugu question won't find an English passage by
its Telugu words.

## Privacy

Files stay on this computer, in `eagle-documents.json` in the settings folder.
The passages picked for a question are sent to the AI provider you chose.

Code: `electron/documents`. Tests: `tests/documents.test.ts`.
