// Which saved entry belongs to which speech service.

import type { SpeechChoice, SpeechProvider } from '../speech';
import { savedKeys, type StoredKeys } from './keys';

type KeyName = { [K in keyof StoredKeys]-?: StoredKeys[K] extends string | undefined ? K : never }[keyof StoredKeys];

export const SPEECH_KEYS: Record<Exclude<SpeechProvider, 'google'>, KeyName> = {
    deepgram: 'deepgramApiKey',
    soniox: 'sonioxApiKey',
    elevenlabs: 'elevenLabsApiKey',
    openai: 'openAiSttApiKey',
    groq: 'groqSttApiKey',
    azure: 'azureApiKey',
    ibmwatson: 'ibmWatsonApiKey',
};

export function speechChoice(provider: SpeechProvider): SpeechChoice {
    const saved = savedKeys();
    return {
        provider,
        key: provider === 'google' ? undefined : saved.get(SPEECH_KEYS[provider]) as string | undefined,
        region: provider === 'azure' ? saved.get('azureRegion') : provider === 'ibmwatson' ? saved.get('ibmWatsonRegion') : undefined,
        model: provider === 'groq' ? saved.get('groqSttModel') : undefined,
    };
}
