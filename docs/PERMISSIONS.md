# Permissions and "Check Eagle"

macOS asks at the first use of the microphone, the sound of other apps and the screen. That must not happen in a meeting.
So **Get Eagle ready** opens at the start, and again before a meeting or practice, as long as one of the three is
missing. When all are on it doesn't come back. The same list is in Settings, **Check Eagle**.

| Needed | How Eagle knows it is on | Test |
| --- | --- | --- |
| Microphone | macOS or Windows says so | Speak: the bar moves and the words appear |
| Sound of the meeting | macOS can't be asked, so Eagle remembers that its test worked | Eagle plays a sentence and shows what it heard |
| Screen | macOS says so | Shows the picture that Eagle gets |
| Speech key, AI key | Saved in Eagle | A test next to each key |

Code: `src/setup/`, `electron/app/readiness.ts`. A meeting started from a calendar reminder doesn't wait for the list.

## Does it ask again?

- **Not for every meeting.** macOS keeps the answer.
- **After an update, today: possibly.** The builds aren't signed with an Apple Developer account, so macOS can take a new
  build for a different app. The list then shows what is missing. If Eagle is on in System Settings and still doesn't
  work, switch it off and on. With a Developer ID signature and the same app ID in every version, the answers normally
  survive updates. So never change `appId` in `package.json`.
- **The screen, now and then.** macOS 15 repeated the question about once a month, and 15.1 made it rarer for apps in
  regular use ([MacRumors](https://macrumors.com/2024/10/07/apple-screen-recording-popup-update)). An app can't turn that
  off; Apple has an exception only for screen sharing products
  ([Apple forum](https://developer.apple.com/forums/thread/765103)). Eagle takes one tiny picture when it opens, which it
  doesn't keep or send, so that the question comes then and not in a meeting.
