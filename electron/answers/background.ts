// What the picked agent knows about the user: the resume and job description, or what they typed about the
// next meeting, and the documents that belong to that agent.

import { DocumentStore } from '../documents/DocumentStore';
import { agentOf, toMeetingType, type Agent } from '../meeting/meetingTypes';
import { currentInfo, infoText } from '../meeting/meetingInfo';
import { ProfileStore } from '../profile/ProfileStore';
import { speechTerms } from '../profile/speechTerms';
import { appSettings } from '../storage/settings';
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

export const pickedAgent = (): Agent => agentOf(toMeetingType(appSettings().get('meetingType')));

const meetingInfo = () => infoText(currentInfo(appSettings().get('meetingInfo'), Date.now()));

/** Words the speech service should expect. */
export const expectedWords = (): string[] => (pickedAgent() === 'work'
    ? speechTerms(`${meetingInfo()}\n${DocumentStore.getInstance().overview('work')}`)
    : ProfileStore.getInstance().getKeyterms());

export const savedBackground: Background = {
    profile: () => readOrEmpty('profile', () => (pickedAgent() === 'work' ? meetingInfo() : ProfileStore.getInstance().getPromptContext())),
    documents: question => readOrEmpty('documents', () => DocumentStore.getInstance().getContext(question, pickedAgent())),
    wholeDocuments: () => readOrEmpty('documents', () => DocumentStore.getInstance().whole(pickedAgent())),
    allDocuments: () => readOrEmpty('documents', () => DocumentStore.getInstance().overview(pickedAgent())),
};
