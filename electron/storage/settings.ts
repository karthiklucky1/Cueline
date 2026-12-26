// Settings that aren't secret: settings.json in the app's data folder.

import path from 'path';
import type { ChatArea } from '../autodetect/ChatAreaWatcher';
import type { MeetingType } from '../meeting/meetingTypes';
import { isRecord, readJson, replaceFile } from './files';

export interface AppSettings {
    isUndetectable?: boolean;
    /** interview, coding, presentation or board; see electron/meeting/meetingTypes.ts */
    meetingType?: MeetingType;
    /** When the interview starts, as an ISO time. */
    interviewAt?: string | null;
    autoAnswer?: boolean;
    autoPopup?: boolean;
    overlayOpacity?: number;
    chatWatch?: boolean;
    chatArea?: ChatArea | null;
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
