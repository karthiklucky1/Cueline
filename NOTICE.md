# Notice

This project is based on Natively, originally developed by Evin John
(https://github.com/BrdgAI/Natively, mirrored from the original
evinjohnn/natively-cluely-ai-assistant repository).

Eagle (named Cueline until December 2026) is a modified version of Natively
v2.0.6, the last release published
under the GNU Affero General Public License v3.0 (AGPL-3.0). Later Natively
releases (from June 2026) use a different, non-commercial "Personal Use Source
License"; no code from those releases is included here.

Copyright of the original code remains with its authors. Changes made by the
Eagle project are released under the same AGPL-3.0 license; see LICENSE.
"Natively" is the name of the original project and is used here only to give
credit. Eagle is not affiliated with or endorsed by the Natively authors.

## Changes from Natively v2.0.6 (December 2026)

- Renamed the app, packages, native audio module and app ID to Cueline, and later to Eagle.
- New app icon and an amber accent color in place of blue.
- Removed the original author's install ping, Google Analytics ID, donation
  prompts, social links and profile photo.
- Update checks now point to this project's repository and are skipped until it is
  configured (electron/config/project.ts).
- Live answers use a simpler style: two short paragraphs with key words in
  bold, and no invented experience.
- About screen links to this project's source and credits Natively.
- Resume and job description support rebuilt as open code (electron/profile),
  replacing Natively's closed paid profile module; the Pro upgrade button is removed.
- Live-call features: auto-answer, chat watching, repeat skipping, overlay
  transparency and click-through (electron/autodetect).
- Replaced nearly all remaining code with new code (docs/OWN_CODE_PLAN.md).
