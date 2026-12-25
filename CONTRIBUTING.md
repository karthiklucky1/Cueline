# Working on Eagle

You need Node.js 22 or newer, and Rust for the sound module.

```bash
npm install
npm run build:native
npm start      # runs the app
npm test       # type check and tests
```

- Start with [docs/APP_SHELL.md](docs/APP_SHELL.md). Each part has its own page in `docs/`.
- Add a test for what you change, and update the part's page in the same pull request.
- **Never copy code from Natively**, above all not from versions since June 2026. Why:
  [docs/OWN_CODE_PLAN.md](docs/OWN_CODE_PLAN.md).
- Say in the pull request on which system you tried it.

Bugs and ideas go in GitHub issues. Security problems: [SECURITY.md](SECURITY.md). Everyone here follows the
[Code of Conduct](CODE_OF_CONDUCT.md).
