// The cloud AI services Eagle knows, and the models it offers for each. Used by the main
// process and the screens, so nothing here may need Node or a browser.
// Checked against the services' own model pages on 2026-12-25.

export type CloudService = 'gemini' | 'openai' | 'claude' | 'groq';

interface ServiceInfo {
    name: string;
    /** The first one is used when nothing else was picked. */
    models: [id: string, name: string][];
}

export const CLOUD: Record<CloudService, ServiceInfo> = {
    gemini: { name: 'Gemini', models: [['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite'], ['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.1-pro-preview', 'Gemini 3.1 Pro']] },
    openai: { name: 'OpenAI', models: [['chat-latest', 'GPT Instant (latest)']] },
    claude: { name: 'Claude', models: [['claude-sonnet-5-6', 'Claude Sonnet 5.6'], ['claude-haiku-5-5', 'Claude Haiku 5.5']] },
    groq: { name: 'Groq', models: [['openai/gpt-oss-120b', 'GPT-OSS 120B'], ['qwen/qwen3.8-27b', 'Qwen 3.8 27B']] },
};
export const CLOUD_SERVICES = Object.keys(CLOUD) as CloudService[];

/** Which service answers when the picked model's service has no key, or fails. */
export const FALLBACK_ORDER: CloudService[] = ['openai', 'claude', 'groq', 'gemini'];

export const usualModel = (service: CloudService): string => CLOUD[service].models[0][0];

/** The one Groq model that can look at pictures, and how many it takes. */
export const GROQ_PICTURES = { model: 'qwen/qwen3.8-27b', most: 3 };

/** Models earlier versions offered that are switched off or replaced since, and the short names they used. */
const REPLACED: Record<string, string> = {
    'gemini': usualModel('gemini'),
    'gemini-3.1-flash-lite-preview': usualModel('gemini'),
    'gemini-pro': 'gemini-3.1-pro-preview',
    'gpt-4o': usualModel('openai'),
    'gpt-5.3-chat-latest': usualModel('openai'),
    'claude': usualModel('claude'),
    'claude-sonnet-4-6': usualModel('claude'),
    'llama': usualModel('groq'),
    'llama-3.3-70b-versatile': usualModel('groq'),
};

/** The model to use for one that was saved earlier. */
export const currentModel = (id: string): string => REPLACED[id] ?? id;

/** Null for a model on this computer or a service of one's own. */
export function serviceOf(model: string): CloudService | null {
    if (/^(gemini-|models\/)/.test(model)) return 'gemini';
    if (/^claude-/.test(model)) return 'claude';
    // Groq names models after their makers: openai/gpt-oss-120b, qwen/qwen3.8-27b
    if (/^[\w-]+\/|^(llama|gemma|mixtral|qwen)/.test(model)) return 'groq';
    if (/^(gpt-|chatgpt-|chat-latest$|o\d)/.test(model)) return 'openai';
    return null;
}
