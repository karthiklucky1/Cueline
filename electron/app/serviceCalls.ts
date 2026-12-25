// Settings for the AI services and for speech to text.

import { app, dialog } from 'electron';
import { AI } from '../ai/AI';
import { listModels } from '../ai/modelList';
import { CLOUD_SERVICES, type CloudService } from '../ai/models';
import { ensureOllama, ollamaModels } from '../ai/ollama';
import { describeAiError } from '../answers/aiErrors';
import type { Done } from '../api';
import { listDevices, level, record } from '../audio/recorder';
import { ANSWER_LANGUAGES, RECOGNITION_LANGUAGES } from '../config/languages';
import { handle, tell } from '../ipc';
import { testSpeechKey } from '../speech';
import { savedKeys } from '../storage/keys';
import { SPEECH_KEYS, speechChoice } from '../storage/speechChoice';
import { appSettings } from '../storage/settings';

const KEY = { gemini: 'geminiApiKey', openai: 'openaiApiKey', claude: 'claudeApiKey', groq: 'groqApiKey' } as const;
const EXTRA = { gemini: 'geminiPreferredModel', openai: 'openaiPreferredModel', claude: 'claudePreferredModel', groq: 'groqPreferredModel' } as const;
/** Only when Eagle runs from its source code, so that a developer needs no Settings. */
const FROM_ENV = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', claude: 'CLAUDE_API_KEY', groq: 'GROQ_API_KEY' } as const;

export function aiKey(service: CloudService): string | undefined {
    return savedKeys().get(KEY[service]) || (app.isPackaged ? undefined : process.env[FROM_ENV[service]]);
}

export const ownServices = () => [...savedKeys().get('curlProviders'), ...savedKeys().get('customProviders')];

async function attempt(work: () => Promise<unknown> | unknown, explain: (error: unknown) => string): Promise<Done> {
    try {
        await work();
        return { success: true };
    } catch (error) {
        console.error('[Settings]', error);
        return { success: false, error: explain(error) };
    }
}
const inOwnWords = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function registerAiCalls(ai: AI, modelPicked: () => void): void {
    const saved = savedKeys();

    handle('savedKeys', () => ({
        ai: Object.fromEntries(CLOUD_SERVICES.map(s => [s, !!aiKey(s)])) as Record<CloudService, boolean>,
        extraModels: Object.fromEntries(CLOUD_SERVICES.map(s => [s, saved.get(EXTRA[s])])),
        speech: Object.fromEntries(Object.entries(SPEECH_KEYS).map(([s, name]) => [s, !!saved.get(name)])) as any,
        sttProvider: saved.get('sttProvider'),
        groqSttModel: saved.get('groqSttModel'),
        azureRegion: saved.get('azureRegion'),
        googleServiceAccountPath: saved.get('googleServiceAccountPath'),
    }));
    handle('saveAiKey', (service, key) => attempt(() => saved.set(KEY[service], key.trim()), inOwnWords));
    handle('testAiKey', (service, key) => attempt(() => {
        const used = key.trim() || aiKey(service);
        if (!used) throw new Error('Enter an API key first.');
        return ai.test(service, used);
    }, describeAiError));
    handle('listAiModels', async service => {
        let models;
        const done = await attempt(async () => { models = await listModels(service, aiKey(service) ?? ''); }, describeAiError);
        return { ...done, models };
    });
    handle('setExtraModel', (service, model) => saved.set(EXTRA[service], model));

    const use = (id: string) => {
        ai.model = id;
        modelPicked();
        tell('modelChanged', ai.model);
    };
    handle('getModel', () => ai.model);
    handle('setModel', id => attempt(() => use(id), inOwnWords));
    handle('getDefaultModel', () => saved.get('defaultModel'));
    handle('setDefaultModel', id => attempt(() => { saved.set('defaultModel', id); use(id); }, inOwnWords));

    handle('getFastAnswers', () => appSettings().get('fastAnswers') ?? false);
    handle('setFastAnswers', on => {
        appSettings().set('fastAnswers', !!on);
        tell('fastAnswersChanged', !!on);
    });
    handle('ollamaModels', ollamaModels);
    handle('startOllama', ensureOllama);
    handle('ownServices', ownServices);
    handle('saveOwnService', service => attempt(() => saved.saveCurlProvider({ ...service, responsePath: service.responsePath ?? '' }), inOwnWords));
    handle('deleteOwnService', id => {
        saved.deleteProvider(id);
        if (saved.get('defaultModel') === id) saved.set('defaultModel', ''); // back to the usual model
        if (ai.model === id) use(saved.get('defaultModel'));
    });
    handle('answerLanguages', () => ANSWER_LANGUAGES);
    handle('getAnswerLanguage', () => saved.get('aiResponseLanguage'));
    handle('setAnswerLanguage', language => { if (ANSWER_LANGUAGES.includes(language)) saved.set('aiResponseLanguage', language); });
}

/** Google's library finds the account file through this variable. */
export function useGoogleAccount(): void {
    const file = savedKeys().get('googleServiceAccountPath');
    if (file) process.env.GOOGLE_APPLICATION_CREDENTIALS = file;
}

/** `changed` runs after every change that the running speech services need to know. */
export function registerSpeechCalls(changed: () => void): void {
    const saved = savedKeys();
    const set = <K extends Parameters<typeof saved.set>[0]>(name: K, value: any) => { saved.set(name, value); changed(); };

    handle('setSpeechService', service => set('sttProvider', service));
    handle('saveSpeechKey', (service, key) => attempt(() => set(SPEECH_KEYS[service], key.trim()), inOwnWords));
    handle('testSpeechKey', (service, key, region) => attempt(() => {
        const choice = speechChoice(service);
        return testSpeechKey({ ...choice, key: key.trim() || choice.key, region: region || choice.region });
    }, inOwnWords));
    handle('setWhisperModel', model => set('groqSttModel', model));
    handle('setAzureRegion', region => set('azureRegion', region.trim()));
    handle('pickGoogleAccount', async () => {
        const { canceled, filePaths: [file] } = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
        if (canceled || !file) return { success: false, cancelled: true };
        saved.set('googleServiceAccountPath', file);
        useGoogleAccount();
        changed();
        return { success: true };
    });
    handle('spokenLanguages', () => RECOGNITION_LANGUAGES);
    handle('getSpokenLanguage', () => saved.get('sttLanguage'));
    handle('setSpokenLanguage', id => { if (id in RECOGNITION_LANGUAGES) set('sttLanguage', id); });

    handle('microphones', () => listDevices('microphone'));
    handle('speakers', () => listDevices('computer'));
    let stopTest = () => { };
    handle('stopMicrophoneTest', () => stopTest());
    handle('startMicrophoneTest', device => {
        stopTest();
        let problem: string | undefined;
        stopTest = record('microphone', device, m => {
            if (m.sound) tell('microphoneLevel', Math.sqrt(level(m.sound))); // the root makes quiet speech visible
            else if (m.problem) console.error('[Microphone test]', problem = m.problem);
        });
        return problem ? { success: false, error: problem } : { success: true };
    });
}
