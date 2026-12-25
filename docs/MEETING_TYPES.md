# Meeting types and short answers

## Meeting type

Pick it in quick settings (the gear on the overlay), under **Live call**. It is
remembered for the next call and applies from the next answer.

| Type | What an answer looks like |
| --- | --- |
| Interview | Two short paragraphs in your own voice |
| Coding | Approach, full code, complexity, edge cases |
| Presenting | One bold sentence, two or three short points, a line back to your talk |
| Board | Bottom line, why, risk, next step |

Code: `electron/meeting/meetingTypes.ts`. To add a type, such as the planned
group discussion, add its name to `MEETING_TYPES`, its format to `FORMATS` and a
button in `src/components/LiveCallSection.tsx`.

## Short answer

Press **Short** on the overlay, or ⌘⌥S (Ctrl+Alt+S on Windows), for one or two
sentences on whatever was asked last. It works in every meeting type and
replaces an answer that is still being written. The shortcut can be changed in
Settings with the others.
