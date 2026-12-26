// Everything the screens and the main process say to each other. Types only: the preload runs
// in a sandbox and can't load other files, so it has its own list of names, checked against this.
// See docs/APP_SHELL.md.

import type { CloudService } from './ai/models';
import type { ListedModel } from './ai/modelList';
import type { AutoSkip } from './autodetect/AutoAnswerController';
import type { LiveSettings } from './autodetect/LiveCallManager';
import type { PracticeSummary } from './autodetect/practiceReport';
import type { CalendarEvent } from './calendar/events';
import type { LanguageOption } from './config/languages';
import type { DocumentInfo } from './documents/DocumentStore';
import type { Agent } from './meeting/meetingTypes';
import type { Shortcut } from './shortcuts/shortcutList';
import type { SpeechProvider } from './speech';
import type { ShareSignature } from './stealth/shareSignals';
import type { StealthVariant } from './stealth/StealthManager';
import type { Brief, MeetingInfo } from './storage/settings';
import type { StoredKeys } from './storage/keys';
import type { Meeting, Notes } from './storage/MeetingStore';

export interface Done { success: boolean; error?: string }
export type Theme = 'system' | 'light' | 'dark';
export interface ThemeState { mode: Theme; resolved: 'light' | 'dark' }
export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export interface Screenshot { path: string; preview: string }
export interface Device { id: string; name: string }

export interface MeetingStart {
    /** null or left out means the computer's own choice. */
    microphone?: string | null;
    speaker?: string | null;
    title?: string;
    calendarEventId?: string;
}

/** Which keys are saved, never the keys themselves. */
export interface SavedKeys extends Pick<StoredKeys, 'sttProvider' | 'groqSttModel' | 'azureRegion' | 'googleServiceAccountPath'> {
    ai: Record<CloudService, boolean>;
    speech: Record<Exclude<SpeechProvider, 'google'>, boolean>;
    extraModels: Partial<Record<CloudService, string>>;
}

export interface OwnServiceForm { id: string; name: string; curlCommand: string; responsePath?: string }

export interface Question {
    text: string;
    pictures?: string[];
    /** Replaces Eagle's usual instructions and the background, for a question said aloud. */
    instructions?: string;
}

/** What the meeting window is told about an answer. `kind` says which one it is. */
export type AnswerNews =
    | { type: 'piece'; kind: string; text: string }
    | { type: 'finished'; kind: string; text: string }
    | { type: 'problem'; text: string };

export type UpdateNews =
    | { state: 'checking' | 'none' | 'failed' }
    | { state: 'found'; version: string; notes: { title: string; items: string[] }[] }
    | { state: 'downloading'; percent: number }
    | { state: 'ready'; version: string };

export interface PracticeState {
    running: boolean;
    finished?: boolean;
    index?: number;
    total?: number;
    question?: string;
    expect?: string;
    summary?: PracticeSummary;
    report?: string;
}

/** What a meeting needs from the system. */
export type Need = 'microphone' | 'sound' | 'screen';
export type Readiness = Record<Need, boolean>;

/** Asked by a screen, answered by the main process. */
export interface Calls {
    // Meetings
    startMeeting(start: MeetingStart): Done;
    endMeeting(): void;
    /** Both give back whether listening is paused now. */
    pauseListening(): boolean;
    resumeListening(): boolean;
    recentMeetings(): Meeting[];
    findMeeting(id: string): Meeting | null;
    renameMeeting(id: string, title: string): boolean;
    editNotes(id: string, changes: Partial<Notes>): boolean;
    deleteMeeting(id: string): boolean;
    /** Looks in one saved meeting, or in all of them. The answer also comes piece by piece as `pastAnswer`. */
    askPast(id: string, question: string, meetingId?: string): { answer?: string; error?: string };

    // Answers. The text comes as `answer` news.
    answerNow(pictures?: string[]): void;
    shortAnswer(): { ok: boolean; error?: string };
    /** Takes a picture of the screen the mouse is on, and answers what it asks. */
    captureAndAnswer(): { ok: boolean; error?: string };
    changeAnswer(how: string): void;
    recap(): void;
    suggestQuestions(): void;
    /** What the documents say that hasn't come up in this meeting. */
    remindMe(): void;
    askEagle(question: Question): void;
    startOver(): void;
    /** Asks the speech service for the last words of the person's own voice. */
    finishMyWords(): void;

    // Live call
    getLiveSettings(): LiveSettings;
    setLiveSetting(name: keyof LiveSettings, value: unknown): LiveSettings;
    screenAreaPicked(area: (Point & Size) | null): void;
    practiceStart(): { ok: boolean; error?: string };
    practiceStop(): void;

    // AI services
    savedKeys(): SavedKeys;
    saveAiKey(service: CloudService, key: string): Done;
    /** An empty key tests the saved one. */
    testAiKey(service: CloudService, key: string): Done;
    listAiModels(service: CloudService): Done & { models?: ListedModel[] };
    setExtraModel(service: CloudService, model: string): void;
    getModel(): string;
    /** For this meeting only. */
    setModel(id: string): Done;
    getDefaultModel(): string;
    setDefaultModel(id: string): Done;
    getFastAnswers(): boolean;
    setFastAnswers(on: boolean): void;
    ollamaModels(): string[];
    startOllama(): boolean;
    ownServices(): OwnServiceForm[];
    saveOwnService(service: OwnServiceForm): Done;
    deleteOwnService(id: string): void;

    // Speech to text and sound
    setSpeechService(service: SpeechProvider): void;
    saveSpeechKey(service: Exclude<SpeechProvider, 'google'>, key: string): Done;
    testSpeechKey(service: Exclude<SpeechProvider, 'google'>, key: string, region?: string): Done;
    setWhisperModel(model: string): void;
    setAzureRegion(region: string): void;
    pickGoogleAccount(): Done & { cancelled?: boolean };
    spokenLanguages(): Record<string, LanguageOption>;
    getSpokenLanguage(): string;
    setSpokenLanguage(id: string): void;
    answerLanguages(): string[];
    getAnswerLanguage(): string;
    setAnswerLanguage(language: string): void;
    microphones(): Device[];
    speakers(): Device[];
    /** What was heard comes as `soundTest` news. */
    startSoundTest(need: 'microphone' | 'sound', device?: string): Done;
    stopSoundTest(): void;

    // Check Eagle
    readiness(): Readiness;
    /** Lets the system ask for the permission, or opens its settings. */
    allow(need: Need): void;
    /** A small picture of the screen, or null when Eagle may not see it. */
    testScreen(): string | null;
    restartEagle(): void;

    // Resume, job description, documents and prep
    profileStatus(): { hasProfile: boolean; profileMode: boolean };
    profileDetails(): any;
    profileUse(on: boolean): Done;
    profileAddFile(kind: 'resume' | 'jd'): Done & { cancelled?: boolean };
    profileAddText(kind: 'resume' | 'jd', title: string, text: string): Done;
    profileText(kind: 'resume' | 'jd'): string;
    profileRemove(kind: 'resume' | 'jd'): Done;
    documentsList(): DocumentInfo[];
    /** For one of the two agents on the home screen. */
    documentsAdd(agent: Agent): Done;
    documentsAddText(title: string, text: string, agent: Agent): Done;
    documentText(id: string): string;
    documentsEnable(id: string, enabled: boolean): Done;
    documentsRemove(id: string): Done;
    prepResearch(topic: string, agent: Agent): Done;
    prepApprove(id: string, text: string): Done;
    /** What to say in the next work meeting, from the documents of the work agent. */
    getBrief(): Brief | null;
    /** Forgotten after a day and a half. */
    getMeetingInfo(): MeetingInfo;
    setMeetingInfo(info: MeetingInfo): void;
    makeBrief(info: MeetingInfo): Done & { brief?: Brief };

    // The interview time the person typed in, as an ISO time
    getMeetingTime(agent: Agent): string | null;
    setMeetingTime(agent: Agent, at: string | null): Done;

    // Calendar
    calendarConnected(): boolean;
    calendarConnect(): Done;
    calendarDisconnect(): void;
    upcomingEvents(): CalendarEvent[];

    // Hiding from screen share
    getUndetectable(): boolean;
    setUndetectable(on: boolean): void;
    stealthInfo(): StealthInfo;
    hideWhenSharing(on: boolean): void;
    stealthTest(): { text: string; hiddenInMeetingApps: boolean | null; applied?: string };
    shareLearnBegin(): { ok: boolean; error?: string };
    shareLearnFinish(): { ok: boolean; learned?: ShareSignature[]; error?: string };
    shareForget(): void;

    // The app and its windows
    showMeetingWindow(): void;
    showHomeWindow(): void;
    toggleWindow(): void;
    /** The window that calls this gets this size. */
    fitWindow(size: Size): void;
    toggleModelPicker(at: Point): void;
    toggleQuickSettings(at: Point): void;
    takeScreenshot(): Screenshot | null;
    /** null when the person pressed Esc. */
    takePartScreenshot(): Screenshot | null;
    openLink(url: string): void;
    getOpenAtLogin(): boolean;
    setOpenAtLogin(on: boolean): void;
    getTheme(): ThemeState;
    setTheme(mode: Theme): void;
    getShortcuts(): Shortcut[];
    setShortcut(id: string, keys: string): boolean;
    resetShortcuts(): Shortcut[];
    checkForUpdates(): void;
    downloadUpdate(): void;
    installUpdate(): void;
}

export interface StealthInfo {
    platform: string;
    osVersion: string;
    autoHideOnShare: boolean;
    signatures: ShareSignature[];
    variant: StealthVariant;
    sharing: boolean;
    shareReason: string;
    watching: boolean;
    watcherError: string;
    lastTest: string;
}

/** Told by the main process to every window. */
export interface News {
    answer: AnswerNews;
    pastAnswer: { id: string; piece: string };
    autoAnswer: { kind: 'question' | 'task' | 'chat' | 'screen'; question: string; qtype?: string; preview?: string };
    autoSkip: AutoSkip;
    transcript: { speaker: 'interviewer' | 'user'; text: string; final: boolean };
    audioProblem: { source: string; message: string };
    listening: { paused: boolean };
    sessionReset: void;
    screenshot: Screenshot;
    practice: PracticeState;
    liveSettings: LiveSettings;
    shareState: { sharing: boolean; reason: string };
    meetingsUpdated: void;
    meetingTimeChanged: { agent: Agent; at: string | null };
    modelChanged: string;
    fastAnswersChanged: boolean;
    undetectableChanged: boolean;
    themeChanged: ThemeState;
    shortcutsChanged: Shortcut[];
    soundTest: { need: Need; level?: number; text?: string; problem?: string };
    update: UpdateNews;
}

/** What the screens get as `window.electronAPI`: every call, and `onX` for every piece of news. */
export type Api =
    & { [K in keyof Calls]: (...args: Parameters<Calls[K]>) => Promise<ReturnType<Calls[K]>> }
    & { [K in keyof News as `on${Capitalize<K>}`]: (listener: (news: News[K]) => void) => () => void };
