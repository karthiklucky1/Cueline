// What the AI is told about pictures of the meeting chat and the shared screen.

import { NOTHING } from '../session/Answers';

const HOW = `Read the whole message, also when it is long. If it is code or a coding problem, solve it with complete code. If it is a requirement or a task, say how you would do it and what you would ask first. If it has several questions, answer each one, in order.`;

/** They said "I put it in the chat". */
export const CHAT_CUE = `SCREEN CONTEXT: The attached picture shows the meeting chat. Answer the newest question, requirement, task or code problem that the other side posted in it. ${HOW} If no chat can be seen in the picture, say only: "Open the chat, so that I can read it."`;

/** Something changed in the meeting's window. Often it's nothing. */
export const MEETING_NEWS = `SCREEN CONTEXT: The attached pictures show the window of the meeting app, oldest first. Something in it just changed. With more than one picture, they may be parts of one long message the user scrolled through.

First decide whether the newest picture shows a new question, requirement, task or code problem for the user: in a chat message, or on a screen that the other side shares. Reply with only the word ${NOTHING} when
- there is none: only people, video, names, controls, a greeting, thanks, a reaction, a link without a question, small talk or a notice from the app;
- it is still being typed in the message field;
- the user asks it of the others. Their own messages are usually on the right, in another color or marked "You". But a message like "Tell me about yourself" is something the user gets asked, whoever posted it, so answer it;
- it is only a list of other chats or an old message;
- EARLIER ANSWERS already answer it and the pictures show no more of it than before.

Otherwise answer it. ${HOW} If the start or the end of the message is cut off, answer what can be read and add one last line: "Scroll in the chat to show me the rest."`;

/** They said what they want, without asking. */
export const TASK = `This sounds like a requirement or a task, not a question. Say what the user can answer right now: what they understood, how they would do it, and what has to be cleared up first. If the words turn out not to ask anything of the user, reply with only the word ${NOTHING}.`;

/** The screen at the moment something was said about it. */
export const WHILE_SPEAKING = 'SCREEN CONTEXT: The attached picture is the user\'s screen at the moment this was said. It can show what is meant: the page, file, error or design they are looking at together. When it does, be concrete about what is on it, with the names that can be read there. When it has nothing to do with it, answer from the words alone and don\'t mention the picture. Eagle\'s own window is not part of it.';

/** The user pressed Capture, so there is something to answer. */
export const CAPTURED = `SCREEN CONTEXT: The user took the last attached picture just now, because it shows something they need an answer to. Earlier pictures only matter when a long message goes on across them. Look for the newest question, requirement, task or code problem from the other side, first in the meeting chat if one can be seen, then in the rest of the picture. ${HOW} Eagle's own window is not part of it. If there is nothing to answer, say in one sentence what the picture shows.`;

export const SCREEN_CUE = 'SCREEN CONTEXT: The attached image is the screen the interviewer is talking about. Answer their question about what is shown. If it is code or a problem statement, solve it.';
