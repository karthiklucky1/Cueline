// Gives the screens `window.electronAPI`, and nothing else from Electron or Node.
// This runs in a sandbox and can only load "electron", so the names are listed here too.
// The types make sure that no name from api.ts is missing.

import { contextBridge, ipcRenderer } from 'electron';
import type { Api, Calls, News } from './api';

const CALLS: Record<keyof Calls, true> = {
    startMeeting: true, endMeeting: true, pauseListening: true, resumeListening: true, recentMeetings: true,
    findMeeting: true, renameMeeting: true, editNotes: true, deleteMeeting: true, askPast: true,
    answerNow: true, shortAnswer: true, captureAndAnswer: true, changeAnswer: true, recap: true, suggestQuestions: true, remindMe: true,
    askEagle: true, startOver: true, finishMyWords: true, getLiveSettings: true, setLiveSetting: true,
    screenAreaPicked: true, practiceStart: true, practiceStop: true, savedKeys: true,
    saveAiKey: true, testAiKey: true, listAiModels: true, setExtraModel: true, getModel: true, setModel: true,
    getDefaultModel: true, setDefaultModel: true, getFastAnswers: true, setFastAnswers: true,
    ollamaModels: true, startOllama: true, ownServices: true, saveOwnService: true, deleteOwnService: true,
    setSpeechService: true, saveSpeechKey: true, testSpeechKey: true, setWhisperModel: true,
    setAzureRegion: true, pickGoogleAccount: true, spokenLanguages: true, getSpokenLanguage: true,
    setSpokenLanguage: true, answerLanguages: true, getAnswerLanguage: true, setAnswerLanguage: true,
    microphones: true, speakers: true, startSoundTest: true, stopSoundTest: true,
    readiness: true, allow: true, testScreen: true, restartEagle: true,
    profileStatus: true, profileDetails: true, profileUse: true, profileAddFile: true, profileAddText: true,
    profileRemove: true, documentsList: true, documentsAdd: true, documentsEnable: true,
    documentsRemove: true, prepResearch: true, prepApprove: true, documentsAddText: true, documentText: true, profileText: true, getBrief: true, makeBrief: true, getMeetingInfo: true, setMeetingInfo: true, getMeetingTime: true, setMeetingTime: true, calendarConnected: true,
    calendarConnect: true, calendarDisconnect: true, upcomingEvents: true, getUndetectable: true, setUndetectable: true,
    stealthInfo: true, hideWhenSharing: true, stealthTest: true,
    shareLearnBegin: true, shareLearnFinish: true, shareForget: true, showMeetingWindow: true,
    showHomeWindow: true, toggleWindow: true, fitWindow: true, toggleModelPicker: true,
    toggleQuickSettings: true, takeScreenshot: true, takePartScreenshot: true, openLink: true,
    getOpenAtLogin: true, setOpenAtLogin: true, getTheme: true, setTheme: true, getShortcuts: true,
    setShortcut: true, resetShortcuts: true, checkForUpdates: true, downloadUpdate: true, installUpdate: true,
};

const NEWS: Record<keyof News, true> = {
    answer: true, pastAnswer: true, autoAnswer: true, autoSkip: true, transcript: true, audioProblem: true,
    listening: true, sessionReset: true, screenshot: true, practice: true, liveSettings: true,
    shareState: true, meetingsUpdated: true, meetingTimeChanged: true, modelChanged: true, fastAnswersChanged: true,
    undetectableChanged: true, themeChanged: true, shortcutsChanged: true,
    soundTest: true, update: true,
};

const api: Record<string, unknown> = {};

for (const name of Object.keys(CALLS)) {
    api[name] = (...args: unknown[]) => ipcRenderer.invoke(name, ...args);
}

for (const name of Object.keys(NEWS)) {
    api[`on${name[0].toUpperCase()}${name.slice(1)}`] = (listener: (news: unknown) => void) => {
        const hear = (_event: unknown, news: unknown) => listener(news);
        ipcRenderer.on(name, hear);
        return () => { ipcRenderer.removeListener(name, hear); };
    };
}

contextBridge.exposeInMainWorld('electronAPI', api as unknown as Api);
