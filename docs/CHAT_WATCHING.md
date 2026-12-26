# Questions in the meeting chat

Someone pastes a question, a requirement or a coding problem into the chat of Teams, Zoom, Meet or any other app.
Eagle can answer it without anybody saying a word.

## Turning it on

1. Open the chat in the meeting.
2. In Eagle's meeting window click **Show Eagle where the chat is**, or the settings button > Live call > Chat area > Pick area.
3. Drag a box around the messages, without the field where you type. Keep Eagle's own window off that spot.

The place is remembered. Pick it again when the chat window moves. Auto-answer has to be on, and the Mac asks once for
Screen Recording.

Without a chat area Eagle looks only when the other side says something like "I put it in the chat". It then reads the
whole screen, so the chat has to be open.

## When nothing happens by itself

Press **Capture chat** at the bottom of the meeting window, or ⌘⌥C (Ctrl+Alt+C on Windows) from any app. It takes a
picture right away and always answers, also with Auto-answer off. Without a chat area the button is called **Capture
screen** and takes the whole screen the mouse is on. Eagle's own windows step aside for the picture. Scroll and press
again for a long message; the pictures of the last minute go along.

## How it works

| Step | File |
| --- | --- |
| Every second a tiny picture of the area is compared with the last one, on this computer | `ChatAreaWatcher.ts`, `ChangeDetector.ts` |
| Once a change has stood still for about a second, a sharp picture of the area goes to the AI service | `LiveCallManager.ts` |
| The AI decides whether the other side asks for something. If not, nothing is shown | `chatPrompts.ts`, `quiet` in `session/Answers.ts` |
| An answer that is still being written is finished first | `session/Answers.ts` |

The change test counts pixels. It used to take the average of the area, which missed a short message in a chat that was
not full yet. Every change that settles costs one AI request, also a "Thanks!".

## Long messages

A picture only holds what is on the screen. If a message is cut off, Eagle answers the part it can read and asks you to
scroll. The pictures of the last minute (three at most) go along, so after scrolling the answer covers all of it. To fit
more without scrolling: make the chat tall or give it its own window, and zoom out in the chat app.

**Reading the text straight from Teams** through the Mac's accessibility interface was looked into on 2026-12-26 and is
not built:

- Chromium, which draws Teams, keeps text that is scrolled out of view in its accessibility tree, so it could work in principle.
- Other developers report that Teams gives it out unreliably:
  [Apple forum](https://developer.apple.com/forums/thread/763286), [Microsoft forum](https://techcommunity.microsoft.com/discussions/teamsdeveloper/enable-accessibility-tree-on-macos-in-the-new-teams-work-or-school/4033014).
- The permission has no read-only form: it also allows controlling the app. On macOS 27.3 Teams and its helper each need
  their own approval, the helper by typing its path ([Recall.ai](https://recall.ai/blog/ax-app-access)).

## Tested

With a mock chat window on Linux and a fake AI: a short message was noticed and sent about 1.5 seconds after it appeared.
A real Teams call, and how well a real AI tells questions from small talk, have not been tested yet.
