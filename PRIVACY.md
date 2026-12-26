# Privacy

Eagle has no server of its own and no analytics. Your data stays on your computer, except for what is listed here.

## What leaves your computer

| What | Where to | When |
| --- | --- | --- |
| Meeting sound, and names from your resume and job description so that they are heard right | The speech service you chose | During a meeting |
| The conversation, your resume, job description, your documents (all of them, or the matching parts when they are long), and screenshots. In work meetings your own words about the meeting instead of the resume and job description. With a chat area picked: a picture of it after each change | The AI service you chose. If it fails, another cloud service you gave a key for | For answers, notes and questions about past meetings |
| Pictures of the meeting window (Teams, Zoom, Meet, Webex, Slack) when something new appears in it, with everything visible in it, such as names, faces and chat. In work and coding meetings also a picture of your screen when a spoken requirement or question is about it | The AI service you picked | During a meeting, as long as **Auto capture** is on. It is on from the start; the button is in the meeting window |
| Your resume and job description, or your words about the work meeting, and your documents | Claude, ChatGPT or Gemini, the one you picked | Also ahead of the first question: when a meeting starts, and from 10 minutes before the time you gave |
| Your topic and prep notes | An AI service that searches the web | When you start research in prep mode |
| App version and system type | GitHub | When Eagle looks for updates |
| Your sign-in | Google | Only if you link Google Calendar |

Nothing is made anonymous first: names said in a meeting are sent as they were said. Each service has its own privacy
policy. With a local Ollama model, and "Fast answers" off, the text for answers stays on your computer; the sound still
goes to your speech service.

## What is stored

Meetings, transcripts, documents, pasted texts, settings and keys are stored in the app's folder on your computer. Keys are encrypted
with your system's key store when it has one. Eagle doesn't save the sound. More: [docs/STORAGE.md](docs/STORAGE.md).

You can delete a meeting in the app. To delete everything, delete the app's folder.

## Permissions

- **Microphone:** to hear you.
- **System audio recording (Mac):** to hear the other side. macOS before 14.2 has no such permission and asks for screen recording.
- **Screen recording:** for Auto capture, screenshots and questions about your screen.

Tell the people in your meetings that you transcribe them where the law asks for it.

Questions: karthiklucky699@gmail.com
