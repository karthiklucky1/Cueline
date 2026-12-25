// Tells the AI which question to answer and which answer shape fits it.

import { classifyQuestion, QuestionType } from '../autodetect/questionDetector';
import { MeetingType } from '../meeting/meetingTypes';

const SHAPES: Record<QuestionType, string> = {
    'About you': 'Follow the "About you" shape.',
    'Behavioral': 'Follow the "Behavioral" shape. A story only if it is really in the background.',
    'Situational': 'Follow the "Situational" shape.',
    'Coding': 'Follow the "Coding" shape: approach, code block, complexity.',
    'System design': 'Follow the "System design" shape.',
    'Experience': 'Follow the "Experience with a tool or skill" shape, using the resume.',
    'Technical': 'Follow the "Technical concept" shape.',
    'General': 'Answer it the way you would in a relaxed conversation.',
};

export function questionText(question: string): string {
    return `QUESTION TO ANSWER NOW (heard live; speech-to-text may have garbled a few words, so infer the most likely intended question and answer that): "${question}"`;
}

/** The shapes belong to the interview prompt, so other meeting types get only the question. */
export function questionGuide(question: string, meetingType: MeetingType, type: QuestionType = classifyQuestion(question)): string {
    const text = questionText(question);
    return meetingType === 'interview' ? `${text}\nQUESTION TYPE: ${type}. ${SHAPES[type]}` : text;
}
