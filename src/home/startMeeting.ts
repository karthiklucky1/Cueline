export interface EventToJoin { id?: string; title: string }

/** Eagle needs a moment to start listening before the first practice question. */
const LISTENING_MS = 2500;

/** Starts listening and swaps the main window for the meeting window. */
export async function startMeeting(event?: EventToJoin) {
    const saved = (name: string) => localStorage.getItem(name);
    const result = await window.electronAPI.startMeeting({
        microphone: saved('preferredInputDeviceId'),
        // "sck" picks the newer way of recording the Mac's own sound
        speaker: saved('useExperimentalSckBackend') === 'true' ? 'sck' : saved('preferredOutputDeviceId'),
        ...(event && { title: event.title, calendarEventId: event.id }),
    });
    if (!result.success) throw new Error(result.error || 'Eagle could not start listening.');
    await window.electronAPI.showMeetingWindow();
}

/** A meeting in which Eagle itself asks the questions. */
export async function startPractice() {
    await startMeeting({ title: 'Practice interview' });
    await new Promise(done => setTimeout(done, LISTENING_MS));
    const result = await window.electronAPI.practiceStart();
    if (!result.ok) throw new Error(result.error || 'Could not start the practice.');
}
