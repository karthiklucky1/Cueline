// Is everything on that a meeting needs? For the "Check Eagle" screen, so that macOS asks its
// questions before a meeting and not in the middle of one. See docs/PERMISSIONS.md.

import { app, desktopCapturer, shell, systemPreferences } from 'electron';
import type { Need, Readiness } from '../api';
import { level, record } from '../audio/recorder';
import { handle, tell } from '../ipc';
import type { SpeechListener } from '../speech';
import { appSettings } from '../storage/settings';
import { preview } from '../windows/screenshots';
import { captureDisplay } from '../windows/pictures';

const MAC = process.platform === 'darwin';
const PRIVACY = 'x-apple.systempreferences:com.apple.preference.security?Privacy_';
/** macOS keeps the permission for recording other apps' sound on the same page as the one for the screen. */
const PAGE: Record<Need, string> = { microphone: 'Microphone', sound: 'ScreenCapture', screen: 'ScreenCapture' };
/** Loudness, from 0 to 1, that is more than noise. */
const HEARD = 0.02;

/** Only macOS and Windows have these switches. */
const allowed = (what: 'microphone' | 'screen') => process.platform === 'linux' || systemPreferences.getMediaAccessStatus(what) === 'granted';

export function readiness(): Readiness {
    const microphone = allowed('microphone');
    const screen = allowed('screen');
    // macOS can't be asked about the sound of other apps, so Eagle remembers that its test worked. An update that
    // macOS takes for a different app loses all permissions together; then that memory is worth nothing either.
    if (MAC && !(microphone && screen) && appSettings().get('soundWorked')) appSettings().set('soundWorked', false);
    return { microphone, screen, sound: !MAC || !!appSettings().get('soundWorked') };
}

/** Lets macOS ask. It asks only once; after that only System Settings can change the answer, so that page opens. */
async function allow(need: Need): Promise<void> {
    if (!MAC) {
        if (need === 'microphone') await shell.openExternal('ms-settings:privacy-microphone');
        return;
    }
    if (need === 'microphone' && systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') {
        await systemPreferences.askForMediaAccess('microphone');
        return;
    }
    // Eagle is on the list only after it has tried
    if (need === 'screen') await lookOnce();
    if (need !== 'sound' && allowed(need)) return;
    await shell.openExternal(PRIVACY + PAGE[need]);
}

const lookOnce = () => desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 32, height: 32 } }).catch(() => []);

export function registerReadiness(openSpeech: () => SpeechListener): void {
    let stop = () => {};
    handle('readiness', readiness);
    handle('allow', need => allow(need));
    handle('restartEagle', () => { app.relaunch(); app.quit(); });

    handle('testScreen', async () => {
        const file = await captureDisplay().catch(() => null);
        return (file && preview(file)) || null;
    });
    handle('stopSoundTest', () => stop());
    // The same recording and speech code as in a meeting, so it tests what a meeting will use
    handle('startSoundTest', (need, device) => {
        stop();
        let problem: string | undefined;
        const speech = openSpeech();
        speech.on('transcript', ({ text }) => tell('soundTest', { need, text }));
        speech.on('error', (error: Error) => tell('soundTest', { need, problem: `Speech to text: ${error.message}` }));
        speech.start();
        const stopRecording = record(need === 'microphone' ? 'microphone' : 'computer', device, m => {
            if (m.paused) speech.notifySpeechEnded();
            if (m.problem) {
                problem = m.problem;
                tell('soundTest', { need, problem });
            }
            if (!m.sound) return;
            const loud = level(m.sound);
            if (need === 'sound' && loud > HEARD && !appSettings().get('soundWorked')) appSettings().set('soundWorked', true);
            tell('soundTest', { need, level: Math.sqrt(loud) }); // the root makes quiet speech visible
            speech.setSampleRate(m.rate!);
            speech.write(m.sound);
        });
        stop = () => {
            stop = () => {};
            stopRecording();
            speech.removeAllListeners();
            speech.on('error', () => {}); // a late error must not crash the app
            speech.stop();
        };
        return problem ? { success: false, error: problem } : { success: true };
    });

    // macOS repeats its question about the screen now and then, at the first picture. Better now than in a meeting.
    if (MAC && allowed('screen')) void lookOnce();
}
