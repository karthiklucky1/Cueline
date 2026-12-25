import { useEffect, useState } from 'react';
import AreaPicker from './windows/AreaPicker';
import { MeetingWindow } from './meeting/MeetingWindow';
import { Home } from './home/Home';
import { Settings, type SettingsPage } from './settings/Settings';
import ModelPicker from './windows/ModelPicker';
import QuickSettings from './windows/QuickSettings';
import { UpdateNotice } from './windows/UpdateNotice';

function MainWindow() {
    const [settings, setSettings] = useState<SettingsPage | null>(null);

    // Older versions kept this choice in the page
    useEffect(() => {
        if (localStorage.getItem('cueline_groq_fast_text') === 'true') window.electronAPI.setFastAnswers(true);
        localStorage.removeItem('cueline_groq_fast_text');
    }, []);

    return (
        <>
            <Home onSettings={(page = 'general') => setSettings(page)} />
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
