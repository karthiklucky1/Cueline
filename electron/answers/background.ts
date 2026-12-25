// The user's resume, job description and documents, for the answers.

import { DocumentStore } from '../documents/DocumentStore';
import { ProfileStore } from '../profile/ProfileStore';
import { Background } from './writer';

/** An answer without the background is better than no answer, so a read error only gets logged. */
function readOrEmpty(what: string, read: () => string): string {
    try {
        return read();
    } catch (e) {
        console.error(`[Answers] Could not read the ${what}:`, e);
        return '';
    }
}

export const savedBackground: Background = {
    profile: () => readOrEmpty('profile', () => ProfileStore.getInstance().getPromptContext()),
    documents: question => readOrEmpty('documents', () => DocumentStore.getInstance().getContext(question)),
};
