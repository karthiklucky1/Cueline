import { useCallback, useEffect, useState } from 'react';
import AreaPicker from './windows/AreaPicker';
import { MeetingWindow } from './meeting/MeetingWindow';
import { Home } from './home/Home';
import { Settings, type SettingsPage } from './settings/Settings';
import { allOn } from './setup/CheckEagle';
import { Setup } from './setup/Setup';
import ModelPicker from './windows/ModelPicker';
import QuickSettings from './windows/QuickSettings';
import { UpdateNotice } from './windows/UpdateNotice';

function MainWindow() {
    const [settings, setSettings] = useState<SettingsPage | null>(null);

    const [setup, setSetup] = useState<{ starting: boolean; done: (go: boolean) => void } | null>(null);
    /** Shows what is still missing, and says whether to go on. With everything on it doesn't show. */
    const ensureReady = useCallback(async (starting: boolean) => {
        const state = await window.electronAPI.readiness();
        if (allOn(state)) return true;
        return new Promise<boolean>(done => setSetup({ starting, done }));
    }, []);
    useEffect(() => { ensureReady(false).catch(e => console.error('[Setup]', e)); }, [ensureReady]);

    // Older versions kept this choice in the page
    useEffect(() => {
        if (localStorage.getItem('cueline_groq_fast_text') === 'true') window.electronAPI.setFastAnswers(true);
        localStorage.removeItem('cueline_groq_fast_text');
    }, []);

    return (
        <>
            <Home onSettings={(page = 'general') => setSettings(page)} ensureReady={ensureReady} />
            {setup && <Setup starting={setup.starting} onSettings={setSettings} onDone={go => { setup.done(go); setSetup(null); }} />}
            {settings && <Settings first={settings} onClose={() => setSettings(null)} />}
            <UpdateNotice />
        </>
    );
}

/** Every Eagle window loads this page; the address says which one it is. */
export default function App() {
    switch (new URLSearchParams(window.location.search).get('window')) {
        case 'overlay': return <MeetingWindow />;
        case 'settings': return <QuickSettings />;
        case 'model-selector': return <ModelPicker />;
        case 'area-picker': return <AreaPicker />;
        default: return <MainWindow />;
    }
}
