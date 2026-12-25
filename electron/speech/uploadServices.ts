// How each upload service is spoken to.

import type { UploadService } from './UploadListener';

function form(wav: Buffer, fields: [string, string][]): FormData {
    const data = new FormData();
    data.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'speech.wav');
    fields.forEach(([name, value]) => data.append(name, value));
    return data;
}

export function groq(key: string, model = 'whisper-large-v3-turbo'): UploadService {
    return {
        name: 'Groq',
        request: (wav, language) => ({
            url: 'https://api.groq.com/openai/v1/audio/transcriptions',
            headers: { Authorization: `Bearer ${key}` },
            body: form(wav, [['model', model], ['language', language.iso639], ['temperature', '0'], ['response_format', 'json']]),
        }),
        read: answer => answer.text ?? '',
    };
}

export function openAiUpload(key: string): UploadService {
    return {
        name: 'OpenAI',
        request: (wav, language) => ({
            url: 'https://api.openai.com/v1/audio/transcriptions',
            headers: { Authorization: `Bearer ${key}` },
            body: form(wav, [['model', 'gpt-transcribe'], ['languages[]', language.iso639], ['response_format', 'json']]),
        }),
        read: answer => answer.text ?? '',
    };
}

export function azure(key: string, region = 'eastus'): UploadService {
    return {
        name: 'Azure Speech',
        request: (wav, language) => ({
            url: `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${language.bcp47}`,
            headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000' },
            body: wav,
        }),
        read: answer => answer.DisplayText ?? '',
    };
}

/** Watson picks the language through the model name. */
function watsonModel(bcp47: string, label: string): string {
    if (['en-US', 'fr-FR', 'de-DE'].includes(bcp47)) return bcp47;
    if (bcp47 === 'pt-PT') return 'pt-BR_Telephony';
    if (/^(ru|tr|te)-/.test(bcp47)) throw new Error(`IBM Watson can't transcribe ${label}. Pick another speech service in Settings.`);
    return `${bcp47 === 'en-CA' ? 'en-US' : bcp47}_Telephony`;
}

export function watson(key: string, region = 'us-south'): UploadService {
    return {
        name: 'IBM Watson',
        request: (wav, language) => ({
            url: `https://api.${region}.speech-to-text.watson.cloud.ibm.com/v1/recognize?model=${watsonModel(language.bcp47, language.label)}`,
            headers: { Authorization: `Basic ${Buffer.from(`apikey:${key}`).toString('base64')}`, 'Content-Type': 'audio/wav' },
            body: wav,
        }),
        read: answer => (answer.results ?? []).map((part: any) => part.alternatives?.[0]?.transcript ?? '').join(' '),
    };
}
