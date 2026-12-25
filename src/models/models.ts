// Which AI models can be picked, given the keys that are saved.

import { CLOUD, CLOUD_SERVICES, type CloudService } from '../../electron/ai/models';

export interface Model { id: string; name: string; from: string }

export { CLOUD, CLOUD_SERVICES, type CloudService };

/** "gpt-5.3-mini" -> "Gpt 5.3 Mini", for models Eagle has no name for. */
export function readableName(id: string): string {
    for (const service of CLOUD_SERVICES) {
        const known = CLOUD[service].models.find(m => m[0] === id);
        if (known) return known[1];
    }
    return id.replace(/^ollama-|^.*\//, '').split(/[-_\s]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

export function availableModels(saved: any, own: { id: string; name: string }[] = [], local: string[] = []): Model[] {
    const list: Model[] = [];
    for (const service of CLOUD_SERVICES) {
        if (!saved?.[`has${capital(service)}Key`]) continue;
        const { name: from, models } = CLOUD[service];
        for (const [id, name] of models) list.push({ id, name, from });
        const preferred = saved[`${service}PreferredModel`];
        if (preferred && !list.some(m => m.id === preferred)) list.push({ id: preferred, name: readableName(preferred), from });
    }
    for (const p of own) list.push({ id: p.id, name: p.name, from: 'Your own' });
    for (const id of local) list.push({ id: `ollama-${id}`, name: id, from: 'On this computer' });
    return list;
}

/** Asks the main process for everything `availableModels` needs. One failing source doesn't hide the others. */
export async function loadModels(): Promise<Model[]> {
    const api = window.electronAPI;
    const [saved, own, local] = await Promise.all([
        api.getStoredCredentials().catch(() => null),
        api.getCustomProviders().catch(() => []),
        api.getAvailableOllamaModels().catch(() => []),
    ]);
    return availableModels(saved, own ?? [], local ?? []);
}
