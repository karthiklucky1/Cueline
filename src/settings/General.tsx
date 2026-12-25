import { useEffect, useState } from 'react';
import ScreenShareSection from '../components/settings/ScreenShareSection';
import { useSavedSwitch } from '../ui/useSaved';
import { version } from '../../package.json';
import { Button, Choice, Group, Row, SwitchRow, useLoaded, type Option } from './parts';

const THEMES: Option[] = [['system', 'Same as the computer'], ['light', 'Light'], ['dark', 'Dark']];
const NAMES: Option[] = [['none', 'Eagle'], ['terminal', 'Terminal'], ['settings', 'System Settings'], ['activity', 'Activity Monitor']];

export function General() {
    const api = window.electronAPI;
    const [hidden, setHidden] = useLoaded(api.getUndetectable, false);
    const [atLogin, setAtLogin] = useLoaded(api.getOpenAtLogin, false);
    const [theme, setTheme] = useLoaded(async () => (await api.getThemeMode()).mode as string, 'system');
    const [name, setName] = useLoaded(async () => (await api.getDisguise()) as string, 'none');
    const [languages] = useLoaded(async () => (await api.getAiResponseLanguages()).map((l): Option => [l.code, l.label]).sort((a, b) => a[1].localeCompare(b[1])), []);
    const [language, setLanguage] = useLoaded(async () => (await api.getAiResponseLanguage()) || 'English', 'English');
    const [transcript, setTranscript] = useSavedSwitch('cueline_interviewer_transcript', true);

    useEffect(() => {
        const offs = [api.onUndetectableChanged(setHidden), api.onDisguiseChanged(setName)];
        return () => offs.forEach(off => off());
    }, []);

    return <>
        <Group title="Screen sharing">
            <SwitchRow name="Hide Eagle from screen share" note="People you share your screen with don't see Eagle's windows." on={hidden} onChange={on => { setHidden(on); api.setUndetectable(on); }} />
            <Row name="Name while hidden" note={hidden ? 'Turn hiding off to change this.' : 'The app name and icon used while Eagle is hidden.'}>
                <Choice label="Name while hidden" value={name} options={NAMES} disabled={hidden} onChange={v => { setName(v); api.setDisguise(v as any); }} />
            </Row>
        </Group>
        <div className="mb-8"><ScreenShareSection /></div>
        <Group title="Eagle">
            <Row name="Language of the answers"><Choice label="Language of the answers" value={language} options={languages} onChange={v => { setLanguage(v); api.setAiResponseLanguage(v); }} /></Row>
            <SwitchRow name="Show the transcript in meetings" on={transcript} onChange={setTranscript} />
            <Row name="Colors"><Choice label="Colors" value={theme} options={THEMES} onChange={v => { setTheme(v); api.setThemeMode(v as any); }} /></Row>
            <SwitchRow name="Open Eagle when I log in" on={atLogin} onChange={on => { setAtLogin(on); api.setOpenAtLogin(on); }} />
            <Updates />
        </Group>
    </>;
}

function Updates() {
    const [text, setText] = useState('');
    useEffect(() => {
        const api = window.electronAPI;
        const offs = [
            api.onUpdateChecking(() => setText('Checking…')),
            api.onUpdateAvailable(i => setText(`Version ${i.version} is out. See the note in the corner.`)),
            api.onUpdateNotAvailable(() => setText('You have the newest version.')),
            api.onUpdateError(() => setText('Could not check. Are you online?')),
        ];
        return () => offs.forEach(off => off());
    }, []);
    const check = () => { setText('Checking…'); window.electronAPI.checkForUpdates().catch(() => setText('Could not check. Are you online?')); };
    return <Row name={`Version ${version}`} note={text}><Button onClick={check} disabled={text === 'Checking…'}>Check for updates</Button></Row>;
}
