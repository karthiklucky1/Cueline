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
| Meeting chat | A new message in a mock chat window, "Thanks!", Capture chat, Capture screen |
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
9. **Teams chat:** in a test call show Eagle where the chat is. Post a question, a long message and "Thanks". Then try Capture chat and ⌘⌥C.
10. **Hiding:** share your screen in that test call and ask the other person whether they see Eagle.
11. **Other AIs:** ask the same two questions with Claude, ChatGPT and Gemini. Compare tone and how soon the answer starts.
