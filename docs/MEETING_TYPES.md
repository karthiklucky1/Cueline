# Agents, meeting types and short answers

## Two agents

Home asks what the meeting is. Each choice has its own prompt and its own documents.

| | Interview | Work meeting |
| --- | --- | --- |
| For | Job interviews | Client calls, sales, presentations, any meeting at work |
| Sounds like | A candidate | A colleague who knows the project |
| Knows | Resume, job description, interview documents | Work documents and what you typed about the meeting. Never the resume |
| Asks before | When it is; offers practice | When it is, title, topic, points to say or not forget |
| Extra | Practice interview | **What should I say?** before the meeting, **Remind me** during it |

All fields are optional. The words about a work meeting are forgotten after 36 hours, so an old topic never ends up in a
new meeting. In a work meeting Eagle makes no promises or prices on its own; it suggests to check and come back.

Code: `electron/answers/background.ts` (what each agent knows), `electron/meeting/meetingInfo.ts` (the short form),
`src/home/AgentPicker.tsx`, `Brief.tsx`, `MeetingTime.tsx`, `Material.tsx`.

## Meeting type

Pick it in quick settings (the gear on the overlay), under **Live call**. It is
remembered for the next call and applies from the next answer. Interview and coding
belong to the interview agent; work meeting, presenting and board to the work agent.

| Type | What an answer looks like |
| --- | --- |
| Interview | About half a minute of talk in your own voice, built around one real detail from your background |
| Coding | Approach, full code, complexity, edge cases |
| Work meeting | What you would say as a colleague, from the project documents |
| Presenting | One bold sentence, two or three short points, a line back to your talk |
| Board | Bottom line, why, risk, next step |

Code: `electron/meeting/meetingTypes.ts`. To add a type, such as the planned
group discussion, add its name to `MEETING_TYPES`, its format to `FORMATS` and a
button in `src/windows/LiveCallSection.tsx`.

## Short answer

Press **Short** on the overlay, or ⌘⌥S (Ctrl+Alt+S on Windows), for one or two
sentences on whatever was asked last. It works in every meeting type and
replaces an answer that is still being written. The shortcut can be changed in
Settings with the others.
