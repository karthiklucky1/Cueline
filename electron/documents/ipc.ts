// Settings screen calls for documents and prep notes.

import { dialog } from 'electron';
import { describeAiError } from '../answers/aiErrors';
import type { AI } from '../ai/AI';
import { savedBackground } from '../answers/background';
import { AnswerWriter, NO_MATERIAL, collectAnswer } from '../answers/writer';
import { handle } from '../ipc';
import { FIRST_TYPE, MeetingType, agentOf, toAgent, toMeetingType } from '../meeting/meetingTypes';
import { currentInfo, toMeetingInfo } from '../meeting/meetingInfo';
import { researchPrompt, researchTopic } from '../prep/webResearch';
import { appSettings } from '../storage/settings';
import { DocumentStore, Result } from './DocumentStore';

const MEETING_NAMES: Record<MeetingType, string> = {
    interview: 'job interview',
    coding: 'live coding interview',
    work: 'meeting at work, with a client, colleagues or a customer',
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

    handle('getBrief', () => appSettings().get('brief') ?? null);
    handle('getMeetingInfo', () => currentInfo(appSettings().get('meetingInfo'), Date.now()));
    const saveInfo = (typed: unknown) => {
        const info = toMeetingInfo(typed);
        appSettings().set('meetingInfo', { ...info, at: new Date().toISOString() });
        return info;
    };
    handle('setMeetingInfo', info => { saveInfo(info); });
    handle('makeBrief', async typed => {
        const { title, topic } = saveInfo(typed);
        try {
            const text = await collectAnswer(new AnswerWriter(ai, savedBackground).fromMaterial('brief', `Today is ${new Date().toDateString()}.`));
            const brief = { title: title || topic, text, at: new Date().toISOString() };
            appSettings().set('brief', brief);
            return { success: true, brief };
        } catch (error) {
            console.error('[Brief] Failed:', error);
            return { success: false, error: error instanceof Error && error.message === NO_MATERIAL ? NO_MATERIAL : describeAiError(error) };
        }
    });

    handle('documentsList', () => store().list());

    handle('documentsAdd', async (agent): Promise<Result> => {
        const picked = await dialog.showOpenDialog({
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md'] }],
        });
        const errors: string[] = [];
        for (const file of picked.canceled ? [] : picked.filePaths) {
            const result = await store().addFile(file, toAgent(agent));
            if (!result.success) errors.push(result.error!);
        }
        return errors.length ? { success: false, error: errors.join(' ') } : { success: true };
    });

    handle('documentsAddText', (title, text, agent) => attempt(() => store().addText(String(title ?? ''), String(text ?? ''), toAgent(agent))));
    handle('documentText', id => store().textOf(id));
    handle('documentsEnable', (id, enabled) => attempt(() => store().setEnabled(id, !!enabled)));
    handle('documentsRemove', id => attempt(() => store().remove(id)));
    handle('prepApprove', (id, text) => attempt(() => store().approve(id, String(text ?? ''))));

    handle('prepResearch', async (rawTopic, rawAgent): Promise<Result> => {
        const topic = String(rawTopic ?? '').trim().slice(0, MAX_TOPIC_CHARS);
        if (topic.length < 3) return { success: false, error: 'Type a topic first.' };
        if (researching) return { success: false, error: 'Still researching the last topic.' };
        researching = true;
        try {
            const agent = toAgent(rawAgent);
            const type = toMeetingType(appSettings().get('meetingType'));
            const meeting = MEETING_NAMES[agentOf(type) === agent ? type : FIRST_TYPE[agent]];
            const r = await researchTopic(ai.researchProviders(), researchPrompt(topic, meeting, new Date()));
            return store().addDraft(`Prep: ${topic}`, agent, r.text, r.sources, r.suggestionsHtml);
        } catch (e) {
            console.error('[Prep] Research failed:', e);
            return { success: false, error: describeAiError(e) };
        } finally {
            researching = false;
        }
    });
}
