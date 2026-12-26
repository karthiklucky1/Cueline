# Eagle roadmap

What karthik asked for in December 2026, and what the code has today.

| Item | Today | Plan |
| --- | --- | --- |
| Profile shows 2 years instead of 5 | **Fixed.** The number counted jobs, not years. It now adds up the job dates (see [PROFILE.md](PROFILE.md)). | |
| Answers that fit the meeting type | **Built.** Interview, coding, presenting and board ([MEETING_TYPES.md](MEETING_TYPES.md)). | |
| Quick short answers on demand | **Built.** A button and a shortcut ([MEETING_TYPES.md](MEETING_TYPES.md)). | |
| Answers from a document | **Built.** Files you add are searched for each question ([DOCUMENTS.md](DOCUMENTS.md)). | Search by meaning as well as by words. |
| Prep mode | **Built.** Web research with sources; you approve the notes first ([PREP.md](PREP.md)). | |
| Ready before the meeting | **Built.** Asks for the time, lets Claude, ChatGPT or Gemini read everything before it, and offers practice for interviews ([ANSWERS.md](ANSWERS.md#getting-ready-before-the-meeting)). | Measure the time saved with a real key. |
| Questions in the meeting chat, requirements about the screen | **Built.** Finds the meeting window by itself ([CHAT_WATCHING.md](CHAT_WATCHING.md)). | Try in a real Teams call. |
| Permissions before the first meeting | **Built** ([PERMISSIONS.md](PERMISSIONS.md)). | Sign with an Apple Developer account, so that updates don't ask again. |
| Interview and work agents | **Built.** Own prompt and documents each ([MEETING_TYPES.md](MEETING_TYPES.md)). | Try in a real client call. |
| Group discussion | Not available. | Later. Meeting types are designed so it can be added as one more type. |

Each item gets its own change, with tests and a page or section in `docs/`. What is used to build it: [TECHNOLOGY.md](TECHNOLOGY.md). What to
try by hand: [TESTING.md](TESTING.md). Both grow with every change, not at the end.
