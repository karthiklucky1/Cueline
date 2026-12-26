// What the AI is told about pictures of the meeting chat and the shared screen.

import { NOTHING } from '../session/Answers';

const HOW = `Read the whole message, also when it is long. If it is code or a coding problem, solve it with complete code. If it is a requirement or a task, say how you would do it and what you would ask first. If it has several questions, answer each one, in order.`;

/** They said "I put it in the chat". */
export const CHAT_CUE = `SCREEN CONTEXT: The attached picture shows the meeting chat. Answer the newest question, requirement, task or code problem that the other side posted in it. ${HOW} If no chat can be seen in the picture, say only: "Open the chat, so that I can read it."`;

/** Something changed in the chat. It can be anything, also the user's own message. */
export const CHAT_NEWS = `SCREEN CONTEXT: The attached pictures show the meeting chat, oldest first. Something new just appeared in it. With more than one picture, they may be parts of one long message the user scrolled through.

First decide whether the other side is asking the user for something in the newest message: a question, a requirement, a task or a code problem. Reply with only the word ${NOTHING} when
- it is a greeting, thanks, a reaction, a link without a question, small talk or a notice from the app;
- the user wrote it (their messages are usually on the right, in another color or marked "You");
- EARLIER ANSWERS already answer it and the pictures show no more of it than before.

Otherwise answer it. ${HOW} If the start or the end of the message is cut off, answer what can be read and add one last line: "Scroll in the chat to show me the rest."`;

/** The user pressed Capture, so there is something to answer. */
export const CAPTURED = `SCREEN CONTEXT: The user took the last attached picture just now, because it shows something they need an answer to. Earlier pictures only matter when a long message goes on across them. Look for the newest question, requirement, task or code problem from the other side, first in the meeting chat if one can be seen, then in the rest of the picture. ${HOW} If there is nothing to answer, say in one sentence what the picture shows.`;

export const SCREEN_CUE = 'SCREEN CONTEXT: The attached image is the screen the interviewer is talking about. Answer their question about what is shown. If it is code or a problem statement, solve it.';
