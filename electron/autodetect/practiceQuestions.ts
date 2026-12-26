// Script for practice mode: the computer reads these aloud like an interviewer,
// so the whole pipeline (audio, transcription, echo filter, question types,
// auto-answers, repeat skipping) can be tested without another person.
// Pure data, unit tested against the question-type rules.

import type { QuestionType } from './questionDetector';

export interface PracticeQuestion {
    text: string;
    /** The type Eagle should show for this question. */
    expect: QuestionType | 'Repeat (skipped)';
    /** Seconds to wait after reading it, so the answer can appear and be read. */
    waitSeconds: number;
}

const QUIET_MS = 3000;
const LONGEST_EXTRA_MS = 100_000;

/** Whether the next question should wait, because the person is still saying their answer. */
export const stillAnswering = (lastWordAt: number, waitingSince: number, now: number): boolean =>
    now - lastWordAt < QUIET_MS && now - waitingSince < LONGEST_EXTRA_MS;

export const PRACTICE_QUESTIONS: PracticeQuestion[] = [
    { text: 'Hi, thanks for joining us today. To start, tell me about yourself.', expect: 'About you', waitSeconds: 16 },
    { text: 'Tell me about a time you had a conflict with a teammate. How did you handle it?', expect: 'Behavioral', waitSeconds: 18 },
    { text: 'What is the difference between a process and a thread?', expect: 'Technical', waitSeconds: 15 },
    { text: 'Our team runs about two hundred services on AWS, and most of them are written in Python. How would you design a rate limiter for them?', expect: 'System design', waitSeconds: 18 },
    { text: 'Write a function that checks whether a string is a palindrome. What is its time complexity?', expect: 'Coding', waitSeconds: 18 },
    { text: 'What would you do if a production release broke one hour before a client demo?', expect: 'Situational', waitSeconds: 16 },
    { text: 'Have you worked with Docker or Kubernetes in your projects?', expect: 'Experience', waitSeconds: 15 },
    { text: 'Sorry, could you tell me about yourself once more?', expect: 'Repeat (skipped)', waitSeconds: 8 },
    { text: 'Last question. What are your salary expectations?', expect: 'About you', waitSeconds: 15 },
];
