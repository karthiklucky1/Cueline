// Sends each request to the model that was picked, and to another service when that one
// can't answer. See docs/AI_SERVICES.md.

import { isModelMissingError } from '../answers/aiErrors';
import { collectAnswer, type AnswerAI } from '../answers/writer';
import type { ResearchProvider } from '../prep/webResearch';
import { connect, type CloudClient } from './cloud';
import { listModels, standIn } from './modelList';
import { FALLBACK_ORDER, currentModel, serviceOf, usualModel, type CloudService } from './models';
import { askOllama } from './ollama';
import { askOwnService, type OwnService } from './ownService';
import type { AiRequest, Ask, Picture, Words } from './request';

const LOCAL = 'ollama-';
/** OpenAI's Instant model can't search the web; this one can. */
const OPENAI_SEARCH_MODEL = 'gpt-6.3-astra';

/** Read each time, so a changed key or language counts from the next answer on. */
export interface AiSettings {
    key(service: CloudService): string | undefined;
    ownServices(): (OwnService & { id: string })[];
    language(): string;
    /** Text answers come from Groq, whichever model is picked. */
    groqFirst(): boolean;
}

/** The outside world, replaced in tests. */
export interface AiParts {
    connect(service: CloudService, key: string): CloudClient;
    listModels: typeof listModels;
    readPicture(file: string): Promise<Picture>;
    askOllama: Ask;
    askOwnService(service: OwnService, request: AiRequest): Promise<string>;
}

export class AI implements AnswerAI {
    private picked = usualModel('gemini');
    private readonly clients = new Map<CloudService, { key: string; client: CloudClient }>();
    /** Models an account turned out not to have, and what is used instead. */
    private readonly standIns = new Map<string, string>();

    constructor(private readonly settings: AiSettings, private readonly parts: AiParts) {}

    /** The model that answers from now on. */
    get model(): string { return this.picked; }
    set model(id: string) { this.picked = currentModel(id); }

    async *streamChat(message: string, imagePaths: string[] = [], context?: string, system = ''): Words {
        const pictures = await Promise.all(imagePaths.map(file => this.parts.readPicture(file)));
        yield* this.answer({
            message: context ? `${context}\n\nQUESTION:\n${message}` : message,
            system: this.inLanguage(system),
            pictures,
        });
    }

    /** Lets the picked service read the instructions ahead of the first question. False when it can't. */
    async warm(system: string): Promise<boolean> {
        const client = this.earlyReader();
        if (!client?.warm) return false;
        await client.warm(this.standIns.get(this.picked) ?? this.picked, this.inLanguage(system));
        return true;
    }

    /** True when long instructions cost little time, because the service keeps them between questions. */
    get readsAhead(): boolean { return !!this.earlyReader()?.warm; }

    private earlyReader(): CloudClient | null {
        const service = serviceOf(this.picked);
        return service && !(this.settings.groqFirst() && this.settings.key('groq')) ? this.client(service) : null;
    }

    private inLanguage(system: string): string {
        return `${system}\n\nWrite in ${this.settings.language()}, also when the conversation or these instructions are in another language. Code stays code.`.trim();
    }

    /** One whole text, in the language the instructions ask for. */
    write(system: string, message: string): Promise<string> {
        return collectAnswer(this.answer({ system, message, pictures: [] }));
    }

    /** Really asks for an answer, so a missing payment shows up too. */
    async test(service: CloudService, key: string): Promise<void> {
        const client = this.parts.connect(service, key);
        const request = { system: '', message: 'Reply with the word OK.', pictures: [] as Picture[] };
        for await (const _ of this.withStandIn(service, key, client, usualModel(service), request)) return;
        throw new Error('The service sent back an empty answer.');
    }

    /** Services that can search the web, the picked one first. */
    researchProviders(): ResearchProvider[] {
        const picked = serviceOf(this.picked);
        const names = (['claude', 'openai', 'gemini'] as const).filter(name => this.settings.key(name));
        return names.sort((a, b) => Number(b === picked) - Number(a === picked)).map(name => ({
            name,
            client: this.client(name)!.raw,
            models: [...new Set([...(name === picked ? [this.picked] : []), name === 'openai' ? OPENAI_SEARCH_MODEL : usualModel(name)])],
        }));
    }

    private async *answer(request: Omit<AiRequest, 'model'>): Words {
        let firstProblem: unknown;
        for (const attempt of this.attempts(request)) {
            let started = false;
            try {
                for await (const words of attempt.ask()) {
                    started = true;
                    yield words;
                }
                if (started) return;
                throw new Error('The AI model sent back an empty answer.');
            } catch (error) {
                if (started) throw error; // half an answer is on screen already
                console.warn(`[AI] ${attempt.name} could not answer:`, error instanceof Error ? error.message : error);
                firstProblem ??= error;
            }
        }
        throw firstProblem ?? new Error('No AI provider is set up.');
    }

    /** What to try, in order. */
    private attempts(request: Omit<AiRequest, 'model'>): { name: string; ask(): Words }[] {
        const list: { name: string; ask(): Words }[] = [];
        const picked = this.picked;
        const service = serviceOf(picked);
        const cloud = (name: CloudService, model: string) => {
            const client = this.client(name);
            if (client && !list.some(a => a.name === name)) list.push({ name, ask: () => this.withStandIn(name, this.settings.key(name)!, client, model, request) });
        };

        if (this.settings.groqFirst() && !request.pictures.length) cloud('groq', service === 'groq' ? picked : usualModel('groq'));

        const own = this.settings.ownServices().find(s => s.id === picked);
        // Someone who picked their own service or this computer may not want the conversation to go
        // anywhere else, so there is no other service to fall back on.
        if (own) {
            const { askOwnService } = this.parts;
            list.push({ name: own.name, ask: async function* () { yield await askOwnService(own, { ...request, model: '' }); } });
            return list;
        }
        if (picked.startsWith(LOCAL)) {
            list.push({ name: 'Ollama', ask: () => this.parts.askOllama({ ...request, model: picked.slice(LOCAL.length) }) });
            return list;
        }
        if (service) cloud(service, picked);
        for (const other of FALLBACK_ORDER) cloud(other, usualModel(other));
        return list;
    }

    /** When the account doesn't have the model, asks once more with one it does have. */
    private async *withStandIn(service: CloudService, key: string, client: CloudClient, wanted: string, request: Omit<AiRequest, 'model'>): Words {
        const model = this.standIns.get(wanted) ?? wanted;
        let started = false;
        try {
            for await (const words of client.ask({ ...request, model })) {
                started = true;
                yield words;
            }
            return;
        } catch (error) {
            if (started || !isModelMissingError(error)) throw error;
            const ids = await this.parts.listModels(service, key).then(list => list.map(m => m.id), () => [] as string[]);
            const other = standIn(service, ids.filter(id => id !== model), usualModel(service));
            if (!other) throw error;
            console.warn(`[AI] ${service} has no model "${model}" for this account; using "${other}".`);
            this.standIns.set(wanted, other);
        }
        yield* client.ask({ ...request, model: this.standIns.get(wanted)! });
    }

    private client(service: CloudService): CloudClient | null {
        const key = this.settings.key(service);
        if (!key) return null;
        const known = this.clients.get(service);
        if (known?.key === key) return known.client;
        const client = this.parts.connect(service, key);
        this.clients.set(service, { key, client });
        return client;
    }
}

/** The AI with the real services behind it. */
export function createAi(settings: AiSettings, readPicture: AiParts['readPicture']): AI {
    return new AI(settings, { connect, listModels, readPicture, askOllama, askOwnService });
}

