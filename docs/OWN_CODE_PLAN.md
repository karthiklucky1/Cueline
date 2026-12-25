# Making Eagle our own code

Status: all seven steps are done. What is left is testing on real computers and a check by a lawyer.

## Where the code comes from

Eagle started as a copy of Natively v2.0.6 by Evin John. The first commit of
this repository says so, and a line-by-line comparison confirmed it: about 89% of the code lines matched.

Now 53 of 12,870 code lines (0.4%) are the same as a line in v2.0.6 (upstream commit `ea59bcf`). They are
lines such as `import` statements, colour settings and calls that Electron or Rust libraries prescribe.
Blank lines, lock files and images were not counted.

What the comparison can't show: the new parts were written by an AI that had read the old code to learn what
each part did. The designs, names and files are new, but this was not a "clean room" rewrite, where the writers
never see the original. Tell the lawyer this.

Still from Natively on purpose: `LICENSE`, `NOTICE.md`, `docs/UPSTREAM_CHANGELOG.md`, stored names that keep old
data working, and the git history. Issue forms and `.gitignore` are also largely unchanged.

## What the license allows

Natively v2.0.6 is under **AGPL-3.0**, and Eagle stays under it too until a lawyer has confirmed that it can change.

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
ours. A closed-source or differently licensed Eagle is possible only when nothing
protected of Natively is left. Check that with a lawyer before selling it that way.
This page is not legal advice.

## How to rewrite a part

1. Write down what the part must do: inputs, outputs and behaviour. Do not copy code into it.
2. Write tests from that description.
3. Build a new design from the description, without the Natively file open.
4. Swap it in, delete the old file and run the tests.
5. Compare with v2.0.6 again and update the table above.

Keep the license and notices until a lawyer says they can go.

## Order

| Step | Part | Why here |
| --- | --- | --- |
| 1 (done) | Answers and prompts | Meeting formats and short answers change this part anyway. |
| 2 (done) | Documents and search | Answers from a document need a new search part. |
| 3 (done) | Speech to text | Small separate files with a clear job. |
| 4 (done) | Database, settings and keys | Needs a careful move of existing data. |
| 5 (done) | Screens, one at a time. Unused screens, ads, analytics and paid-version leftovers are removed. | The largest part, with no hard dependencies. |
| 6 (done) | Audio capture (Rust) | Needs testing on real Macs and Windows PCs. |
| 7 (done) | AI services, app shell, windows and IPC | Everything connects here, so it goes last. |

## Pictures

The app icons were made for this project and differ from Natively's. The disguise icons were Natively's; that option is gone (see [APP_SHELL.md](APP_SHELL.md)).
