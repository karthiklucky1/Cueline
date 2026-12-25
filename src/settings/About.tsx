import { EAGLE_REPO_URL, UPSTREAM_REPO_URL } from '../config/project';
import { version } from '../../package.json';
import { Button, Group, Row } from './parts';

const open = (url: string) => () => window.electronAPI.openExternal(url);

export function About() {
    return <>
        <Group title={`Eagle ${version}`}>
            <Row name="Source code" note="Eagle is free software under the AGPL-3.0 license."><Button onClick={open(EAGLE_REPO_URL)}>Open</Button></Row>
            <Row name="Based on Natively" note="Eagle started from Natively by Evin John and contributors, also under AGPL-3.0."><Button onClick={open(UPSTREAM_REPO_URL)}>Open</Button></Row>
        </Group>
        <Group title="Your data">
            <Row name="What stays here" note="Meetings, notes, documents and settings are saved on this computer. Keys are encrypted by the system." />
            <Row name="What is sent" note="Sound goes to the speech service you picked. Text, and screenshots you take, go to the AI service you picked." />
            <Row name="When Eagle listens" note="Only from Start until you end or pause the meeting." />
        </Group>
    </>;
}
