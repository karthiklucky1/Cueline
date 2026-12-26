// Starts Eagle and connects its parts. See docs/APP_SHELL.md for a map.

import { showAppName } from './config/dataIdentity'; // first: it decides where everything is saved
import { app, session, shell } from 'electron';
import { createAi } from './ai/AI';
import { ensureOllama, stopOllama } from './ai/ollama';
import { readPicture } from './ai/pictures';
import { Appearance } from './app/Appearance';
import { startLog } from './app/log';
import { registerReadiness } from './app/readiness';
import { aiKey, ownServices, registerAiCalls, registerSpeechCalls, useGoogleAccount } from './app/serviceCalls';
import { startTheme } from './app/theme';
import { startUpdates } from './app/updates';
import { googleCalendar } from './calendar/GoogleCalendar';
import { registerDocuments } from './documents/ipc';
import { handle, tell } from './ipc';
import { registerMeetingMemory } from './memory/ipc';
import { registerProfile } from './profile/ipc';
import { Meeting, openSpeech } from './session/Meeting';
import { shortcuts } from './shortcuts/Shortcuts';
import { savedKeys } from './storage/keys';
import { addGuideMeeting, meetings } from './storage/meetings';
import { appSettings } from './storage/settings';
import { Windows } from './windows/Windows';
import { takePart, takeWhole } from './windows/screenshots';

const MEETINGS_SHOWN = 200;

function answerMeetingCalls(): void {
    handle('recentMeetings', () => {
        addGuideMeeting();
        return meetings().recent(MEETINGS_SHOWN);
    });
    handle('findMeeting', id => meetings().find(id));
    handle('renameMeeting', (id, title) => meetings().rename(id, title));
    handle('editNotes', (id, changes) => meetings().editNotes(id, changes));
    handle('deleteMeeting', id => meetings().remove(id));
}

function answerAppCalls(): void {
    handle('openLink', url => {
        if (/^(https?|mailto):/i.test(url)) return shell.openExternal(url);
        console.warn('[Links] Not opened:', url);
    });
    handle('getOpenAtLogin', () => app.getLoginItemSettings().openAtLogin);
    handle('setOpenAtLogin', on => app.setLoginItemSettings({ openAtLogin: !!on }));
}

function start(): void {
    session.defaultSession.setSpellCheckerLanguages([]); // it would download word lists from Google
    const keys = savedKeys();
    const ai = createAi({
        key: aiKey,
        ownServices,
        language: () => keys.get('aiResponseLanguage'),
        groqFirst: () => appSettings().get('fastAnswers') ?? false,
    }, readPicture);
    ai.model = keys.get('defaultModel');
    if (ai.model.startsWith('ollama-')) void ensureOllama();
    useGoogleAccount();

    let windows: Windows;
    const screenshot = () => takeWhole(windows, appearance.isHidden).then(picture => tell('screenshot', picture)).catch(error => console.error('[Screenshot]', error));
    const appearance = new Appearance(() => windows, screenshot);
    windows = new Windows(appearance.isHidden);
    const meeting = new Meeting(ai, windows, () => appearance.isHidden);

    startTheme();
    answerMeetingCalls();
    answerAppCalls();
    registerAiCalls(ai, () => windows.closePopups());
    registerSpeechCalls(() => meeting.reconnectSpeech());
    registerReadiness(openSpeech);
    registerProfile();
    registerDocuments(ai);
    registerMeetingMemory(ai);

    handle('takeScreenshot', () => takeWhole(windows, appearance.isHidden));
    const part = () => takePart(windows, appearance.isHidden);
    handle('takePartScreenshot', part);
    const everywhere: Record<string, () => void> = {
        'general:toggle-visibility': () => windows.toggle(),
        'general:take-screenshot': screenshot,
        'general:selective-screenshot': () => {
            part().then(picture => { if (picture) tell('screenshot', picture); }).catch(error => console.error('[Screenshot]', error));
        },
    };
    shortcuts().connect({
        toggle: () => windows.toggle(),
        move: way => windows.move(way),
        changed: () => appearance.updateMenu(),
        pressed: id => { if (!meeting.shortcut(id)) everywhere[id]?.(); },
    });

    const calendar = googleCalendar();
    calendar.answerCalls();
    calendar.on('open', () => windows.showHome());
    calendar.on('start', event => {
        meeting.start({ title: event.title, calendarEventId: event.id });
        windows.showMeeting();
    });

    windows.open();
    appearance.start();
    startUpdates();

    app.on('activate', () => { if (!windows.visible) windows.showCurrent(); });
    app.on('before-quit', () => {
        meeting.end(); // quitting in a meeting still saves it
        stopOllama();
        keys.forget();
    });
}

startLog();
if (!app.isPackaged) require('dotenv').config();
// A second Eagle would fight with the first over the shortcuts and the saved files
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.commandLine.appendSwitch('disable-background-timer-throttling');
    app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
    app.whenReady().then(() => {
        showAppName();
        start();
    }).catch(error => {
        console.error('[Eagle] Could not start:', error);
        app.exit(1);
    });
}
