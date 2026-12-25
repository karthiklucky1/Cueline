import { useCallback, useEffect, useMemo, useState } from 'react';
import { isPressed, type KeyPress } from './keys';

export interface KeyRow { id: string; label: string; accelerator: string; isGlobal: boolean }

/** The person's shortcuts, kept in step with the main process and the other windows. */
export function useKeys() {
    const [rows, setRows] = useState<KeyRow[]>([]);

    useEffect(() => {
        const api = window.electronAPI;
        api.getKeybinds().then(setRows).catch(e => console.error('[keys] could not load the shortcuts', e));
        return api.onKeybindsUpdate(setRows);
    }, []);

    const byId = useMemo(() => new Map(rows.map(r => [r.id, r.accelerator])), [rows]);

    const keysFor = useCallback((id: string) => byId.get(id) ?? '', [byId]);
    const pressed = useCallback((event: KeyPress, id: string) => isPressed(event, byId.get(id)), [byId]);

    /** False when another app or another action already has these keys. */
    const change = useCallback(async (id: string, accelerator: string) => {
        const ok = await window.electronAPI.setKeybind(id, accelerator);
        setRows(await window.electronAPI.getKeybinds());
        return ok;
    }, []);

    const reset = useCallback(async () => setRows(await window.electronAPI.resetKeybinds()), []);

    return { rows, keysFor, pressed, change, reset };
}
