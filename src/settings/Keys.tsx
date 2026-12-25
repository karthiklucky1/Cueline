import { KeyField } from '../keys/KeyCaps';
import { useKeys, type KeyRow } from '../keys/useKeys';
import { Confirm, Group, Row } from './parts';

export function Keys() {
    const { rows, change, reset } = useKeys();
    const list = (some: KeyRow[]) => some.map(r => (
        <Row key={r.id} name={r.label}><KeyField label={r.label} keys={r.accelerator} onChange={keys => change(r.id, keys)} /></Row>
    ));
    return <>
        <Group title="Anywhere" note="These work while you use another app. Click the keys to change them.">{list(rows.filter(r => r.isGlobal))}</Group>
        <Group title="Inside Eagle's windows">{list(rows.filter(r => !r.isGlobal))}</Group>
        <Confirm ask="Go back to Eagle's own shortcuts" sure="Change all of them back?" onYes={reset} />
    </>;
}
