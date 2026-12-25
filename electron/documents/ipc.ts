// Settings screen calls for documents and prep notes.

import { dialog } from 'electron';
import { describeAiError } from '../answers/aiErrors';
import type { AI } from '../ai/AI';
import { handle } from '../ipc';
import { MeetingType, toMeetingType } from '../meeting/meetingTypes';
import { researchPrompt, researchTopic } from '../prep/webResearch';
import { appSettings } from '../storage/settings';
import { DocumentStore, Result } from './DocumentStore';

const MEETING_NAMES: Record<MeetingType, string> = {
    interview: 'job interview',
    coding: 'live coding interview',
    presentation: 'presentation with audience questions',
    board: 'board meeting',
};

const MAX_TOPIC_CHARS = 300;

export function registerDocuments(ai: AI): void {
    const store = () => DocumentStore.getInstance();
    let researching = false;

    const attempt = (action: () => Result | void): Result => {
        try {
            return action() || { success: true };
        } catch (e: any) {
            console.error('[Documents] Failed:', e);
            return { success: false, error: `Could not save: ${e?.message || e}` };
        }
    };

    handle('documentsList', () => store().list());

    handle('documentsAdd', async (): Promise<Result> => {
        const picked = await dialog.showOpenDialog({
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md'] }],
        });
        const errors: string[] = [];
        for (const file of picked.canceled ? [] : picked.filePaths) {
            const result = await store().addFile(file);
            if (!result.success) errors.push(result.error!);
        }
        return errors.length ? { success: false, error: errors.join(' ') } : { success: true };
    });

    handle('documentsEnable', (id, enabled) => attempt(() => store().setEnabled(id, !!enabled)));
    handle('documentsRemove', id => attempt(() => store().remove(id)));
    handle('prepApprove', (id, text) => attempt(() => store().approve(id, String(text ?? ''))));

    handle('prepResearch', async (rawTopic): Promise<Result> => {
        const topic = String(rawTopic ?? '').trim().slice(0, MAX_TOPIC_CHARS);
        if (topic.length < 3) return { success: false, error: 'Type a topic first.' };
        if (researching) return { success: false, error: 'Still researching the last topic.' };
        researching = true;
        try {
            const meeting = MEETING_NAMES[toMeetingType(appSettings().get('meetingType'))];
            const r = await researchTopic(ai.researchProviders(), researchPrompt(topic, meeting, new Date()));
            return store().addDraft(`Prep: ${topic}`, r.text, r.sources, r.suggestionsHtml);
        } catch (e) {
            console.error('[Prep] Research failed:', e);
            return { success: false, error: describeAiError(e) };
        } finally {
            researching = false;
        }
    });
}
