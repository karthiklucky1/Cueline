// API keys and the choices that go with them, encrypted with the system's own key store
// (Keychain on a Mac, DPAPI on Windows). The file name and its contents are the same as
// before the rename, so existing keys keep working.

import fs from 'fs';
import path from 'path';
import { usualModel } from '../ai/models';
import type { SpeechProvider } from '../speech';
import { isRecord, readJson, replaceFile, setAside } from './files';

/** An AI service described by a curl command. `responsePath` says where the answer is, e.g. choices[0].message.content */
export interface CurlProvider {
    id: string;
    name: string;
    curlCommand: string;
    responsePath: string;
}

/** The older kind, without a response path. Can still be used and deleted. */
export type CustomProvider = Omit<CurlProvider, 'responsePath'>;

export interface StoredKeys {
    geminiApiKey?: string;
    groqApiKey?: string;
    openaiApiKey?: string;
    claudeApiKey?: string;
    defaultModel: string;
    geminiPreferredModel?: string;
    groqPreferredModel?: string;
    openaiPreferredModel?: string;
    claudePreferredModel?: string;
    customProviders: CustomProvider[];
    curlProviders: CurlProvider[];
    aiResponseLanguage: string;

    sttProvider: SpeechProvider;
    sttLanguage: string;
    googleServiceAccountPath?: string;
    groqSttApiKey?: string;
    groqSttModel: string;
    openAiSttApiKey?: string;
    deepgramApiKey?: string;
    elevenLabsApiKey?: string;
    sonioxApiKey?: string;
    azureApiKey?: string;
    azureRegion: string;
    ibmWatsonApiKey?: string;
    ibmWatsonRegion: string;

    googleSearchApiKey?: string;
    googleSearchCseId?: string;
}

const DEFAULTS: StoredKeys = {
    defaultModel: usualModel('gemini'),
    customProviders: [],
    curlProviders: [],
    aiResponseLanguage: 'English',
    sttProvider: 'google',
    sttLanguage: 'english-us',
    groqSttModel: 'whisper-large-v3-turbo',
    azureRegion: 'eastus',
    ibmWatsonRegion: 'us-south',
};

/** The part of Electron's safeStorage used here. */
export interface Vault {
    isEncryptionAvailable(): boolean;
    encryptString(text: string): Buffer;
    decryptString(data: Buffer): string;
}

export class KeyStore {
    private values: Partial<StoredKeys> = {};
    private readonly plainFile: string;
    private closed = false;

    constructor(private readonly file: string, private readonly vault: Vault) {
        // Only for systems without a key store (some Linux desktops)
        this.plainFile = `${file}.json`;
        this.values = this.read();
    }

    get<K extends keyof StoredKeys>(name: K): StoredKeys[K] {
        return (this.values[name] || DEFAULTS[name]) as StoredKeys[K];
    }

    /** An empty value removes the entry. */
    set<K extends keyof StoredKeys>(name: K, value: StoredKeys[K]): void {
        const { [name]: _old, ...rest } = this.values;
        this.values = (value ? { ...rest, [name]: value } : rest) as Partial<StoredKeys>;
        this.write();
    }

    all(): StoredKeys {
        return { ...DEFAULTS, ...this.values };
    }

    saveCurlProvider(provider: CurlProvider): void {
        const others = this.get('curlProviders');
        const known = others.some(p => p.id === provider.id);
        this.set('curlProviders', known ? others.map(p => (p.id === provider.id ? provider : p)) : [...others, provider]);
    }

    /** Removes it from both lists. */
    deleteProvider(id: string): void {
        this.set('curlProviders', this.get('curlProviders').filter(p => p.id !== id));
        this.set('customProviders', this.get('customProviders').filter(p => p.id !== id));
    }

    /** Drops everything from memory when the app quits. The file stays. */
    forget(): void {
        this.closed = true; // a late save must not replace the file with an empty one
        this.values = {};
    }

    private read(): Partial<StoredKeys> {
        if (!fs.existsSync(this.file)) {
            const plain = readJson(this.plainFile);
            return isRecord(plain) ? plain as Partial<StoredKeys> : {};
        }
        try {
            const saved = JSON.parse(this.vault.decryptString(fs.readFileSync(this.file)));
            if (!isRecord(saved)) throw new Error('unexpected contents');
            fs.rmSync(this.plainFile, { force: true }); // never keep a readable copy next to it
            return saved as Partial<StoredKeys>;
        } catch (error) {
            // For example when Keychain access was denied. Keep the file: the keys may still be in it.
            console.error('[Keys] The saved keys could not be opened:', error);
            setAside(this.file);
            return {};
        }
    }

    private write(): void {
        if (this.closed) return;
        const content = JSON.stringify(this.values);
        try {
            if (this.vault.isEncryptionAvailable()) {
                replaceFile(this.file, this.vault.encryptString(content));
            } else {
                console.warn('[Keys] This system has no key store, so keys are saved without encryption.');
                replaceFile(this.plainFile, content);
            }
        } catch (error) {
            console.error('[Keys] Not saved:', error);
        }
    }
}

let shared: KeyStore | null = null;

/** Call after the app is ready; the system key store isn't available before that. */
export function savedKeys(): KeyStore {
    if (!shared) {
        const { app, safeStorage } = require('electron');
        shared = new KeyStore(path.join(app.getPath('userData'), 'credentials.enc'), safeStorage);
    }
    return shared;
}
