import { useState } from 'react';
import { Button, Confirm, Group, Problem, Row, useLoaded, type Result } from './parts';

export function CalendarPage() {
    const api = window.electronAPI;
    const [status, , reload] = useLoaded<{ connected: boolean; email?: string }>(api.getCalendarStatus, { connected: false });
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const run = async (work: () => Promise<Result>) => {
        setBusy(true);
        const r: Result = await work().catch(e => ({ success: false, error: String(e?.message ?? e) }));
        setBusy(false);
        setProblem(r.success ? '' : r.error || 'That did not work.');
        reload();
    };
    return (
        <Group title="Calendar" note="Eagle shows your next meeting and reminds you before it starts. It can only read your calendar.">
            <Row name="Google Calendar" note={status.connected ? status.email || 'Linked' : 'Not linked'}>
                {status.connected ? <Confirm ask="Unlink" sure="Unlink calendar?" onYes={() => run(api.calendarDisconnect)} />
                    : <Button main disabled={busy} onClick={() => run(api.calendarConnect)}>{busy ? 'Waiting for your browser…' : 'Link'}</Button>}
            </Row>
            <Problem>{problem}</Problem>
        </Group>
    );
}
