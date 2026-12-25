// The app's meeting database.

import path from 'path';
import { guideMeeting } from './guideMeeting';
import { MeetingStore } from './MeetingStore';

export type { Meeting, MeetingUse, Notes, TranscriptLine } from './MeetingStore';

let shared: MeetingStore | null = null;

export function meetings(): MeetingStore {
    if (!shared) {
        const Database = require('better-sqlite3');
        shared = new MeetingStore(new Database(path.join(require('electron').app.getPath('userData'), 'cueline.db')));
    }
    return shared;
}

/** Gives a new user something to look at. Does nothing once there is any meeting. */
export function addGuideMeeting(): void {
    if (meetings().recent(1).length > 0) return;
    const guide = guideMeeting(new Date());
    meetings().save(guide, Date.parse(guide.date), 5 * 60_000);
}
