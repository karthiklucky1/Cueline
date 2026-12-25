import { useEffect, useMemo, useState } from 'react';
import { Button, Choice, Group, KeyRow, Problem, Row, SwitchRow, useLoaded, type Option } from './parts';

type Service = Parameters<Window['electronAPI']['setSttProvider']>[0];
type WithKey = Exclude<Service, 'google'>;

const SERVICES: [Service, string][] = [
    ['deepgram', 'Deepgram'], ['soniox', 'Soniox'], ['google', 'Google Cloud'], ['openai', 'OpenAI'],
    ['elevenlabs', 'ElevenLabs'], ['groq', 'Groq Whisper'], ['azure', 'Azure'], ['ibmwatson', 'IBM Watson'],
];
/** These send short recordings instead of a live stream, so the text comes a little later. */
const AFTER_A_PAUSE: Service[] = ['groq', 'azure', 'ibmwatson'];

const KEYS: Record<WithKey, { saved: string; link: string }> = {
    deepgram: { saved: 'hasDeepgramKey', link: 'https://console.deepgram.com' },
    soniox: { saved: 'hasSonioxKey', link: 'https://console.soniox.com' },
    openai: { saved: 'hasSttOpenaiKey', link: 'https://platform.openai.com/api-keys' },
    elevenlabs: { saved: 'hasElevenLabsKey', link: 'https://elevenlabs.io/app/settings/api-keys' },
    groq: { saved: 'hasSttGroqKey', link: 'https://console.groq.com/keys' },
    azure: { saved: 'hasAzureKey', link: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeech' },
    ibmwatson: { saved: 'hasIbmWatsonKey', link: 'https://cloud.ibm.com/catalog/services/speech-to-text' },
};
const WHISPER: Option[] = [['whisper-large-v3-turbo', 'Large v3 Turbo, faster'], ['whisper-large-v3', 'Large v3, more exact']];

export function Sound() {
    return <><SpeechToText /><SpokenLanguage /><Devices /></>;
}

function SpeechToText() {
    const api = window.electronAPI;
    const [saved, setSaved, reload] = useLoaded<any>(api.getStoredCredentials, {});
    const [region, setRegion] = useState<string | null>(null);
    const [problem, setProblem] = useState('');
    const service: Service = saved.sttProvider ?? 'google';
    const place = (region ?? saved.azureRegion ?? 'eastus').trim();

    const storeKey: Record<WithKey, (key: string) => Promise<{ success: boolean; error?: string }>> = {
        deepgram: api.setDeepgramApiKey, soniox: api.setSonioxApiKey, openai: api.setOpenAiSttApiKey, elevenlabs: api.setElevenLabsApiKey,
        groq: api.setGroqSttApiKey, azure: api.setAzureApiKey, ibmwatson: api.setIbmWatsonApiKey,
    };
    const pick = async (next: string) => {
        setSaved({ ...saved, sttProvider: next });
        const r = await api.setSttProvider(next as Service);
        setProblem(r.success ? '' : r.error || 'Could not switch the service.');
    };
    const pickAccount = async () => {
        const r = await api.selectServiceAccount();
        if (r.success) reload();
        else if (!r.cancelled) setProblem(r.error || 'Could not use that file.');
    };

    return (
        <Group title="Speech to text" note="Turns what is said in the meeting into text.">
            <Row name="Service" note={AFTER_A_PAUSE.includes(service) ? 'Text comes after each pause, not live.' : 'Text comes live, while people talk.'}>
                <Choice label="Speech service" value={service} options={SERVICES} onChange={pick} />
            </Row>
            {service === 'google' && (
                <Row name="Service account file" note={saved.googleServiceAccountPath?.split(/[\\/]/).pop() ?? 'The JSON file from the Google Cloud console'}>
                    <Button onClick={pickAccount}>Choose file</Button>
                </Row>
            )}
            {service === 'azure' && (
                <Row name="Region" note="For example eastus or westeurope">
                    <input aria-label="Azure region" value={region ?? saved.azureRegion ?? 'eastus'} onChange={e => setRegion(e.target.value)} onBlur={() => { if (place) api.setAzureRegion(place); }} className="w-40 rounded-lg bg-bg-input px-3 py-1.5 text-text-primary outline-none" />
                </Row>
            )}
            {service === 'groq' && (
                <Row name="Whisper model"><Choice label="Whisper model" value={saved.groqSttModel ?? WHISPER[0][0]} options={WHISPER} onChange={async m => { await api.setGroqSttModel(m); reload(); }} /></Row>
            )}
            {service !== 'google' && (
                <KeyRow
                    key={service} name={SERVICES.find(s => s[0] === service)![1]} link={KEYS[service].link} saved={!!saved[KEYS[service].saved]} onChanged={reload}
                    test={key => api.testSttConnection(service, key, service === 'azure' ? place : undefined)} save={storeKey[service]}
                />
            )}
            <Problem>{problem}</Problem>
        </Group>
    );
}

interface Spoken { label: string; group: string; bcp47: string }

function SpokenLanguage() {
    const api = window.electronAPI;
    const [all] = useLoaded<Record<string, Spoken>>(api.getRecognitionLanguages, {});
    const [key, setKey] = useLoaded(api.getSttLanguage, '');
    const options = useMemo(() => Object.entries(all)
        .map(([id, l]): Option => [id, l.label === l.group ? l.label : `${l.group}, ${l.label}`])
        .sort((a, b) => a[1].localeCompare(b[1])), [all]);

    // Nothing chosen yet: start with the language of the computer
    useEffect(() => {
        if (key || !options.length) return;
        const own = Object.keys(all).find(id => all[id].bcp47 === navigator.language) ?? 'english-us';
        setKey(own);
        api.setRecognitionLanguage(own);
    }, [key, options]);

    return (
        <Group title="Language">
            <Row name="Language spoken in the meeting"><Choice label="Language spoken in the meeting" value={key} options={options} onChange={v => { setKey(v); api.setRecognitionLanguage(v); }} /></Row>
        </Group>
    );
}

function Devices() {
    const api = window.electronAPI;
    const named = (list: { id: string; name: string }[]) => list.map((d): Option => [d.id, d.name]);
    const [mics] = useLoaded(async () => named(await api.getInputDevices()), []);
    const [speakers] = useLoaded(async () => named(await api.getOutputDevices()), []);
    const [mic, setMic] = useState(() => localStorage.getItem('preferredInputDeviceId') ?? '');
    const [speaker, setSpeaker] = useState(() => localStorage.getItem('preferredOutputDeviceId') ?? '');
    const [newer, setNewer] = useState(() => localStorage.getItem('useExperimentalSckBackend') === 'true');
    const [testing, setTesting] = useState(false);
    const usual: Option = ['', "The computer's choice"];
    const keep = (name: string, value: string) => (value ? localStorage.setItem(name, value) : localStorage.removeItem(name));

    return (
        <Group title="Microphone and speakers">
            <Row name="Your microphone"><Choice label="Your microphone" value={mic} options={[usual, ...mics]} onChange={v => { setMic(v); keep('preferredInputDeviceId', v); setTesting(false); }} /></Row>
            <Row name="Test the microphone" note={testing ? <Level device={mic} /> : 'Talk and see if the bar moves.'}><Button onClick={() => setTesting(!testing)}>{testing ? 'Stop' : 'Test'}</Button></Row>
            <Row name="Where you hear the others"><Choice label="Where you hear the others" value={speaker} options={[usual, ...speakers]} onChange={v => { setSpeaker(v); keep('preferredOutputDeviceId', v); }} /></Row>
            {/Mac/i.test(navigator.platform) && (
                <SwitchRow name="Use the other way to record Mac sound" note="Try this if Eagle does not hear the other people." on={newer} onChange={on => { setNewer(on); localStorage.setItem('useExperimentalSckBackend', String(on)); }} />
            )}
        </Group>
    );
}

/** Uses the same recording code as a meeting, so it tests what a meeting will use. */
function Level({ device }: { device: string }) {
    const [level, setLevel] = useState(0);
    const [problem, setProblem] = useState('');
    useEffect(() => {
        const api = window.electronAPI;
        const off = api.onAudioTestLevel(setLevel);
        api.startAudioTest(device || undefined).then(r => { if (!r.success) setProblem('The microphone did not start.'); }).catch(e => setProblem(String(e?.message ?? e)));
        return () => { off(); api.stopAudioTest(); };
    }, [device]);
    if (problem) return <span role="alert" className="text-red-400">{problem}</span>;
    return <meter aria-label="Microphone level" min={0} max={1} value={level} className="h-2 w-52" />;
}
