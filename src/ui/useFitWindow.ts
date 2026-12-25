import { useEffect, useRef } from 'react';

/** Keeps a frameless window exactly as big as the element that gets this ref. */
export function useFitWindow<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const watcher = new ResizeObserver(() => {
            const width = Math.ceil(el.offsetWidth), height = Math.ceil(el.offsetHeight);
            if (width && height) window.electronAPI.updateContentDimensions({ width, height });
        });
        watcher.observe(el);
        return () => watcher.disconnect();
    }, []);
    return ref;
}
