import { useState } from 'react';
import { Button } from '../settings/parts';
import { CheckEagle } from './CheckEagle';

/** Comes by itself before a meeting, as long as something is missing. */
export function Setup({ starting, onDone, onSettings }: { starting: boolean; onDone: (go: boolean) => void; onSettings: (page: 'sound' | 'ai') => void }) {
    const [ready, setReady] = useState(false);
    return (
        <div role="dialog" aria-label="Get Eagle ready" className="no-drag fixed inset-0 z-[300] overflow-y-auto bg-bg-main text-text-secondary">
            <div className="mx-auto max-w-2xl px-8 py-12">
                <h1 className="text-xl font-semibold text-text-primary">Get Eagle ready</h1>
                <p className="mb-5 mt-1 text-[13px]">Do this once, before your first meeting, so that nothing asks for permission while you are in a call.</p>
                <CheckEagle onSettings={onSettings} onState={setReady} />
                <div className="mt-5 flex justify-end gap-2">
                    {starting && <Button onClick={() => onDone(false)}>Cancel</Button>}
                    {ready ? <Button main onClick={() => onDone(true)}>{starting ? 'Start' : 'Done'}</Button>
                        : <Button onClick={() => onDone(true)}>{starting ? 'Start anyway' : 'Later'}</Button>}
                </div>
            </div>
        </div>
    );
}
