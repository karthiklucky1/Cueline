# Making Eagle our own code

Status: steps 1 (answers and prompts), 2 (search in past meetings), 3 (speech to text) and 4 (database, settings and keys) are done. Everything else still has Natively code.

## Where the code comes from

Eagle started as a copy of Natively v2.0.6 by Evin John. The first commit of
this repository says so, and a line-by-line comparison confirms it. At the start about
89% of the code lines matched; now about 72% match Natively v2.0.6 (upstream commit `ea59bcf`), ignoring
blank lines and the app's name. Lock files, icons and other assets were not counted.

| Part | Code lines | Same as Natively |
| --- | ---: | ---: |
| Screens (`src/`) | 12,000 | about 88% |
| App shell, windows, IPC, AI services (`electron/*.ts`) | 9,020 | 89% |
| Search in past meetings (`electron/memory`, was `electron/rag`) | 200 | **0%, ours** |
| Database, settings and keys (`electron/storage`) | 480 | **0%, ours** |
| Shortcuts, calendar, Ollama (`electron/shortcuts`, `calendar`, `ai`) | 430 | **0%, ours** |
| Choosing AI models (`electron/services`) | 1,000 | 100% |
| Speech to text (`electron/speech`) | 990 | **0%, ours** |
| Audio capture wrappers (`electron/audio`) | 240 | 100% |
| Audio capture (`native-module`) | 2,360 | 94% |
| Answers and prompts (`electron/answers`, was `electron/llm`) | 310 | **0%, ours** |
| Documents and prep (`electron/documents`, `electron/prep`) | 390 | **0%, ours** |
| Meeting types (`electron/meeting`) | 50 | **0%, ours** |
| Auto-answer and practice (`electron/autodetect`) | 1,180 | **0%, ours** |
| Screen-share hiding (`electron/stealth`) | 660 | **0%, ours** |
| Resume and job description (`electron/profile`) | 230 | **0%, ours** |
| Tests | 1,240 | **0%, ours** |

## What the license allows

Natively v2.0.6 is under **AGPL-3.0**, and so is Eagle while any of that code remains.

- You may use it, change it, rename it, share it and sell it.
- Anyone who gets the app, or uses a changed version over a network, must be
  able to get the full source code of that version under AGPL-3.0.
- Keep `LICENSE`, `NOTICE.md` and the credit to Natively.
- You can't make it closed source, or add rules that stop others from sharing it.

Natively versions from June 2026 on use a different "Personal Use Source
License". It forbids commercial use and competing products. **Never copy code,
prompts or designs from those versions.** The current `main` branch of
`evinjohnn/natively-cluely-ai-assistant` is under that license.

Renaming files, or rewording code while reading the original, does not make it
ours. A closed-source or differently licensed Eagle is possible only when no
Natively code is left. Check that with a lawyer before selling it that way.
This page is not legal advice.

## How to rewrite a part

1. Write down what the part must do: inputs, outputs and behaviour. Do not copy code into it.
2. Write tests from that description.
3. Build a new design from the description, without the Natively file open.
4. Swap it in, delete the old file and run the tests.
5. Compare with v2.0.6 again and update the table above.

Keep the license and notices until the last Natively part is gone.

## Order

| Step | Part | Why here |
| --- | --- | --- |
| 1 (done) | Answers and prompts | Meeting formats and short answers change this part anyway. |
| 2 (done) | Documents and search | Answers from a document need a new search part. |
| 3 (done) | Speech to text | Small separate files with a clear job. |
| 4 (done) | Database, settings and keys | Needs a careful move of existing data. |
| 5 (started) | Screens, one at a time. Unused screens, ads, analytics and paid-version leftovers are removed. | The largest part, with no hard dependencies. |
| 6 | Audio capture (Rust) | Needs testing on real Macs and Windows PCs. |
| 7 | AI services, app shell, windows and IPC | Everything connects here, so it goes last. |

Icons, fonts, sounds and images need the same check: replace each one we can't
show a right to use.
