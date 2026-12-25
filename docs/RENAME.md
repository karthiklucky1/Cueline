# Cueline is now Eagle

The app was renamed in December 2026. Everything people see says Eagle. Some
stored names stay `cueline` on purpose, so nobody loses data.

## What changed

- App name, windows, tray, prompts, installers and permission messages
- App ID: `com.karthiklucky1.eagle` (was `com.cueline.app`)
- Audio module package: `eagle-audio`
- Mac launchers: `Start Eagle (dev).command`, `Build and Start Eagle.command`
- Log on a Mac: `~/Library/Logs/Eagle/eagle.log`

## What stays the same, and why

| Name | Why it stays |
| --- | --- |
| Settings folder `cueline` (Mac: `~/Library/Application Support/cueline`, Windows: `%APPDATA%\cueline`) | Holds meetings, resume, settings and keys. Another app, the Eagle image organizer, may already use a folder called `Eagle`. |
| Mac Keychain entry `cueline Safe Storage` | It decrypts the saved API keys. A new name would make them unreadable. |
| `cueline.db`, `cueline-profile.json`, `cueline-stealth.json`, `cueline_*` browser storage keys | Files and settings that already exist. |
| GitHub repository `karthiklucky1/Cueline` | The repository itself was not renamed. Updates and downloads use this address. |

The code for this is in `electron/config/dataIdentity.ts`. It must be the first
import in `electron/main.ts`.

## After updating on a Mac

- macOS sees Eagle as a new app, so it asks for Microphone and Screen Recording again.
- It may ask to use `cueline Safe Storage` from the Keychain. That is your own
  saved keys; choose Always Allow.
- If "Open when you log in" was on, turn it on again in Eagle.
- The old `Cueline.app` is not removed. Quit it before opening Eagle, since both
  use the same data, then delete it when you're happy with Eagle.
