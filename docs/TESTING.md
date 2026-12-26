# What is tested, and what to try by hand

Add to both lists in the same change that adds a feature.

## Tested by Claude, on Linux, with a fake AI (PR 3, 2026-12-26)

`npm test` runs the automatic tests. The app itself was also started and clicked through:

| Part | Checked |
| --- | --- |
| Agents | Work prompts hold the work documents and the typed points, never the resume; interview prompts the other way round |
| Documents | Three files at once (text, Markdown, PDF), pasting, viewing, removing, the limit of 6, separate lists |
| Long documents | Up to 60,000 characters go in full; above that, the parts that fit |
| Meeting time | Both agents, past times refused, practice starts from the interview card |
| Reading ahead | Claude, ChatGPT and Gemini get the same beginning early as with the question (test with fake services) |
| Before and during a meeting | "What should I say?", "Remind me", the title on the saved meeting |
| Auto capture | A mock Teams window with moving video and a chat, found by itself: "Thanks!" shows nothing, a question is answered, also after moving the window and with Eagle lying over it. With only wild video for 25 seconds: up to 3 requests |
| Requirement | "We need a search box here" gets an answer with a picture of the screen; "When is the release?" one without |
| Capture screen | Picture and answer while Eagle's window stays |
| Get Eagle ready | Opens when something is missing, also before a meeting; Allow, Test, Start anyway, Cancel; the list in Settings. With pretended permissions |
| Hints and lists | None is drawn by the system any more (automatic test) |
| Same person | An answer from 20 minutes ago goes along with the next question |
| Speed | Searching the documents: at most 3 ms with six very long ones |

Not possible there: real AI and speech keys, sound, a real call, macOS permissions, hiding from a screen share, Windows.

## To try on the Mac

1. **Install:** quit Eagle, open the `arm64` dmg, Replace. The name and icon are Eagle everywhere. Old settings are still there.
2. **Interview documents:** pick Interview, open What Eagle knows, add a file and paste a text. Click each one to see its text. A resume longer than 5 pages has to be added again once.
3. **Time and practice:** enter a time, press Train now. Read the first answer aloud.
4. **Answers:** "Tell me about yourself" and one project question. Two paragraphs, relaxed, true to the resume?
5. **Misheard words:** does the line under "You" match what you read aloud?
6. **Short:** press it once. One or two sentences.
7. **Work documents:** pick Work meeting, add a project file, fill in title, topic and points, press What should I say?
8. **Work meeting:** start Eagle, let someone ask about the project. No resume talk? Press Remind me.
9. **Permissions:** Get Eagle ready opens by itself. Allow and Test each line. Then start a meeting: does the Mac still ask anything?
10. **Teams chat:** in a test call open the chat and do nothing else. The meeting window should say "Watching Microsoft Teams". Let the other person post a question, a long message and "Thanks".
11. **Requirement:** pick Work meeting, share your screen, and let the other person say "we need an export button here".
12. **Capture screen:** press it and ⌘⌥C in Teams. Does anything of Teams still open?
13. **One person:** say an answer in your own words, then let them ask "why?" and something related. Does it fit what you said?
14. **Hiding:** share your screen in that test call, point at Eagle's buttons and open its lists. Does the other person see any of it?
15. **Other AIs:** ask the same two questions with Claude, ChatGPT and Gemini. Compare tone and how soon the answer starts.
