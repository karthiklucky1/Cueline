import { useCallback, useEffect, useState } from 'react';

/** An on/off choice kept in localStorage and shared between Eagle's windows. */
export function useSavedSwitch(name: string, otherwise: boolean): [boolean, (on: boolean) => void] {
    const look = useCallback(() => {
        const saved = localStorage.getItem(name);
        return saved === null ? otherwise : saved === 'true';
    }, [name, otherwise]);
    const [on, setOn] = useState(look);

    useEffect(() => {
        const refresh = () => setOn(look());
        window.addEventListener('storage', refresh);
        return () => window.removeEventListener('storage', refresh);
    }, [look]);

    const save = useCallback((next: boolean) => {
        localStorage.setItem(name, String(next));
        // The browser only tells other windows, so tell this one too
        window.dispatchEvent(new Event('storage'));
    }, [name]);
    return [on, save];
}
