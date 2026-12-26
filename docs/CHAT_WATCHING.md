# Auto capture: questions Eagle sees

Someone pastes a question into the chat of Teams, Zoom, Google Meet, Webex or a Slack huddle, or says "we need a filter
here" while you share your screen. Eagle notices both and answers. There is nothing to set up: **Auto capture** is on
from the start, and a button at the bottom of the meeting window switches it off. Auto-answer has to be on too.

## The meeting window

| Step | File |
| --- | --- |
| Finds the meeting by the titles of the open windows, at most three windows | `meetingApps.ts`, `MeetingWatcher.ts` |
| Every second a tiny picture of that window is compared with the last one, on this computer | `ChangeDetector.ts` |
| Once a change has stood still, a sharp picture of only that window goes to the AI service | `LiveCallManager.ts` |
| The AI decides whether it shows a question, requirement or code problem for you. If not, nothing is shown | `chatPrompts.ts`, `quiet` in `session/Answers.ts` |

It is a picture of the window, not of the screen, so the window may be moved, be half the screen, or lie behind others.
It must not be minimised, and **the chat has to be open in it**: Eagle can't read a closed chat.

Parts that keep moving, such as video, are left out until they have been still for a while. A shared screen that changes
a lot still costs requests, so after four pictures in a row that asked nothing Eagle waits 2 seconds, and up to 12 later.
A question that arrives in such a pause is answered after it. Parts that keep moving wait 10 seconds longer each time,
so a video doesn't hold up the chat next to it.

## What was said about the screen

In work and coding meetings a spoken requirement ("we need...", "please add...", "it should...") gets an answer like a
question does (`isRequirement` in `questionDetector.ts`). A picture of the screen the mouse is on goes along with it, and
with spoken questions that point at something ("why is **this** red?") in work meetings. The answer then says
"+ screen" next to the question and shows the picture that was sent. In interviews "we need..." is mostly about the job,
so there it stays quiet; "look at my screen" and "I put it in the chat" work in every meeting.

With "Hide from screen share" on, Eagle isn't in these pictures. With it off, its window can cover part of the screen.

## When nothing happens by itself

**Capture screen**, or ⌘⌥C (Ctrl+Alt+C on Windows) from any app, takes a picture of the whole screen the mouse is on and
always answers. Scroll and press again for a long message; the pictures of the last minute (three at most) go along.

Eagle's windows used to hide for a moment for this picture. The app below then got the mouse, which is the most likely
reason why something like a profile opened in Teams for a second. Now they stay in place: with "Hide from screen share"
on nothing changes at all, otherwise they turn see-through for a moment.

## Limits

- A picture holds only what is visible. If a message is cut off, Eagle answers what it can read and asks you to scroll.
- An app whose window title isn't in `meetingApps.ts` isn't found. Capture screen still works.
- What the user posts themselves is answered only when it is something they would be asked, like "Tell me about yourself".
- Reading the text from Teams through the Mac's accessibility interface was looked into and not built. Others report it
  as unreliable ([Apple forum](https://developer.apple.com/forums/thread/763286)), and the permission also allows
  controlling the app.

There used to be a box to draw around the chat. Nobody has time for that in a meeting, so it is gone.
