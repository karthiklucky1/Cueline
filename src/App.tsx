import { useEffect, useState } from 'react';
import AreaPicker from './components/AreaPicker';
import EagleInterface from './components/EagleInterface';
import SettingsOverlay from './components/SettingsOverlay';
import { Home } from './home/Home';
import { endMeeting } from './home/startMeeting';
import ModelPicker from './windows/ModelPicker';
import QuickSettings from './windows/QuickSettings';
import { UpdateNotice } from './windows/UpdateNotice';

function MainWindow() {
    const [settings, setSettings] = useState<string | null>(null);

    // The main process starts with fast answers off, so give it the saved choice
    useEffect(() => {
        if (localStorage.getItem('cueline_groq_fast_text') === 'true') window.electronAPI.setGroqFastTextMode(true);
    }, []);

    return (
        <>
            <Home onSettings={(tab = 'general') => setSettings(tab)} />
            <SettingsOverlay isOpen={settings !== null} initialTab={settings ?? 'general'} onClose={() => setSettings(null)} />
            <UpdateNotice />
        </>
    );
}

/** Every Eagle window loads this page; the address says which one it is. */
export default function App() {
    switch (new URLSearchParams(window.location.search).get('window')) {
        case 'overlay': return <EagleInterface onEndMeeting={endMeeting} />;
        case 'settings': return <QuickSettings />;
        case 'model-selector': return <ModelPicker />;
        case 'area-picker': return <AreaPicker />;
        default: return <MainWindow />;
    }
}
