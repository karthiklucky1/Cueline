// Settings that aren't secret: settings.json in the app's data folder.

import path from 'path';
import type { MeetingType } from '../meeting/meetingTypes';
import { isRecord, readJson, replaceFile } from './files';

/** What the user typed about their next work meeting. Every field may be empty. */
export interface MeetingInfo { title: string; topic: string; points: string }
export interface Brief { title: string; text: string; at: string }

export interface AppSettings {
    isUndetectable?: boolean;
    /** Also says which agent is picked; see electron/meeting/meetingTypes.ts */
    meetingType?: MeetingType;
    /** With the time it was typed, so that yesterday's meeting doesn't get into today's answers. */
    meetingInfo?: MeetingInfo & { at: string };
    /** What to say in the next work meeting. */
    brief?: Brief;
    /** When the interview starts, as an ISO time. */
    interviewAt?: string | null;
    /** When the next work meeting is, the same way. */
    workMeetingAt?: string | null;
    autoAnswer?: boolean;
    autoPopup?: boolean;
    overlayOpacity?: number;
    autoCapture?: boolean;
    /** The test of the other side's sound worked with this copy of Eagle. */
    soundWorked?: boolean;
    /** Text answers come from Groq, whichever model is picked. */
    fastAnswers?: boolean;
}

export class SettingsFile {
    private values: AppSettings;

    constructor(private readonly file: string) {
        const saved = readJson(file);
        this.values = isRecord(saved) ? saved as AppSettings : {};
    }

    get<K extends keyof AppSettings>(name: K): AppSettings[K] {
        return this.values[name];
    }

    set<K extends keyof AppSettings>(name: K, value: AppSettings[K]): void {
        this.values = { ...this.values, [name]: value };
        try {
            replaceFile(this.file, JSON.stringify(this.values, null, 2));
        } catch (error) {
            console.error('[Settings] Not saved:', error);
        }
    }
}

let shared: SettingsFile | null = null;

/** Call after the app is ready. */
export function appSettings(): SettingsFile {
    shared ??= new SettingsFile(path.join(require('electron').app.getPath('userData'), 'settings.json'));
    return shared;
}
