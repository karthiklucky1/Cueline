import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Pace } from '../electron/ai/Pace';
import { meetingLink, reminders, toEvents } from '../electron/calendar/events';
import { defaultShortcuts, withSaved } from '../electron/shortcuts/shortcutList';
import { guideMeeting } from '../electron/storage/guideMeeting';
import { KeyStore, type Vault } from '../electron/storage/keys';
import { MeetingStore, clock, type Meeting } from '../electron/storage/MeetingStore';
import { SettingsFile } from '../electron/storage/settings';

const { DatabaseSync } = require('node:sqlite'); // same SQL, no native module to build for tests

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'eagle-'));

const meeting = (id: string, extra: Partial<Meeting> = {}): Meeting => ({
    id, title: `Meeting ${id}`, date: '2026-01-02T10:00:00.000Z', duration: '1:05', summary: 'Short', isProcessed: true,
    detailedSummary: { overview: 'We talked.', actionItems: ['Call Ana'], keyPoints: ['Budget'] },
    transcript: [{ speaker: 'interviewer', text: 'Hello', timestamp: 1 }, { speaker: 'user', text: 'Hi', timestamp: 2 }],
    usage: [
        { type: 'assist', timestamp: 3, question: 'Q?', answer: 'A.' },
        { type: 'followup_questions', timestamp: 4, answer: ['One?', 'Two?'] },
    ],
    ...extra,
});

// ---- Meetings ----

test('a meeting comes back as it was saved', () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    store.save(meeting('a', { source: 'calendar', calendarEventId: 'cal1' }), 1000, 65_900);
    const back = store.find('a')!;
    assert.deepEqual([back.title, back.duration, back.source, back.calendarEventId], ['Meeting a', '1:05', 'calendar', 'cal1']);
    assert.deepEqual(back.detailedSummary, meeting('a').detailedSummary);
    assert.deepEqual(back.transcript, meeting('a').transcript);
    assert.deepEqual(back.usage![0], { type: 'assist', timestamp: 3, question: 'Q?', answer: 'A.', items: undefined });
    assert.deepEqual(back.usage![1].items, ['One?', 'Two?']);
    assert.equal(store.find('nope'), null);
});

test('saving again replaces, and unfinished meetings are found', () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    store.save(meeting('a', { isProcessed: false }), 0, 0);
    assert.deepEqual(store.unfinished().map(m => m.id), ['a']);
    store.save(meeting('a'), 0, 0);
    assert.equal(store.unfinished().length, 0);
    assert.equal(store.find('a')!.transcript!.length, 2);
});

test('a failed save keeps the earlier version', () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    store.save(meeting('a'), 0, 0);
    assert.throws(() => store.save(meeting('a', { title: 'New', transcript: [{ speaker: {} as any, text: 'x', timestamp: 0 }] }), 0, 0));
    assert.equal(store.find('a')!.title, 'Meeting a');
    assert.equal(store.find('a')!.transcript!.length, 2);
});

test('list, rename, edit notes, delete, clear', () => {
    const db = new DatabaseSync(':memory:');
    const store = new MeetingStore(db);
    store.save(meeting('old'), 0, 0);
    store.save(meeting('new', { date: '2026-02-01T10:00:00.000Z' }), 0, 0);
    assert.deepEqual(store.recent(10).map(m => m.id), ['new', 'old']);
    assert.deepEqual(store.recent(1).map(m => m.id), ['new']);
    assert.ok(store.rename('old', 'Renamed') && !store.rename('nope', 'x'));
    assert.ok(store.editNotes('old', { overview: 'Edited' }));
    assert.deepEqual(store.find('old')!.detailedSummary, { overview: 'Edited', actionItems: ['Call Ana'], keyPoints: ['Budget'] });
    assert.ok(store.remove('old') && !store.remove('old'));
    assert.equal(db.prepare("SELECT count(*) n FROM transcripts WHERE meeting_id = 'old'").get().n, 0);
    store.clear();
    assert.equal(db.prepare('SELECT (SELECT count(*) FROM meetings) + (SELECT count(*) FROM transcripts) + (SELECT count(*) FROM ai_interactions) n').get().n, 0);
});

test('meetings from older versions open, and the old search copy is removed', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
        CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, start_time INTEGER, duration_ms INTEGER, summary_json TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE transcripts (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, speaker TEXT, content TEXT, timestamp_ms INTEGER, FOREIGN KEY(meeting_id) REFERENCES meetings(id) ON DELETE CASCADE);
        CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, type TEXT, timestamp INTEGER, user_query TEXT, ai_response TEXT, metadata_json TEXT);
        CREATE TABLE chunks (id INTEGER PRIMARY KEY, meeting_id TEXT, cleaned_text TEXT);
        CREATE TABLE vec_chunks_768_rowids (rowid INTEGER PRIMARY KEY, id);
        CREATE TABLE notes_of_someone_else (x);
        INSERT INTO meetings VALUES ('m', 'Old one', 5, 61000, '{"legacySummary":"s"}', '2025-05-05T05:05:05.000Z');
        INSERT INTO meetings VALUES ('broken', 'Broken notes', 5, NULL, '{oops', '2025-05-04T05:05:05.000Z');
        INSERT INTO transcripts (meeting_id, speaker, content, timestamp_ms) VALUES ('m', 'user', 'kept', 1);
        INSERT INTO chunks VALUES (1, 'm', 'copy');
        PRAGMA user_version = 1;`);
    const store = new MeetingStore(db);
    assert.deepEqual(store.recent(5).map(m => [m.title, m.duration, m.summary, m.isProcessed]), [['Old one', '1:01', 's', true], ['Broken notes', '0:00', '', true]]);
    assert.equal(store.find('m')!.transcript![0].text, 'kept');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t: any) => t.name);
    assert.ok(!tables.includes('chunks') && !tables.includes('vec_chunks_768_rowids') && tables.includes('notes_of_someone_else'));
    new MeetingStore(db); // opening again changes nothing
    assert.equal(store.recent(5).length, 2);
});

test('clock and the guide meeting', () => {
    assert.deepEqual([0, 59_999, 60_000, 3_725_000].map(clock), ['0:00', '0:59', '1:00', '62:05']);
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    store.save(guideMeeting(new Date()), 0, 0);
    assert.match(store.recent(1)[0].detailedSummary!.overview!, /Answer now/);
});

// ---- Keys and settings ----

const vault = (over: Partial<Vault> = {}): Vault => ({
    isEncryptionAvailable: () => true,
    encryptString: text => Buffer.from(Buffer.from(text).toString('base64')),
    decryptString: data => Buffer.from(data.toString(), 'base64').toString(),
    ...over,
});

test('keys are saved encrypted, with defaults for the rest', () => {
    const file = path.join(folder(), 'credentials.enc');
    const keys = new KeyStore(file, vault());
    assert.deepEqual([keys.get('sttProvider'), keys.get('azureRegion'), keys.get('groqApiKey')], ['google', 'eastus', undefined]);
    keys.set('groqApiKey', 'secret-1');
    keys.set('sttProvider', 'deepgram');
    assert.ok(!fs.readFileSync(file, 'utf8').includes('secret-1'));
    // Windows has no such file modes; there the user's own folder keeps others out
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0);
    const again = new KeyStore(file, vault());
    assert.deepEqual([again.get('groqApiKey'), again.get('sttProvider')], ['secret-1', 'deepgram']);
    again.set('groqApiKey', '');
    assert.equal(new KeyStore(file, vault()).get('groqApiKey'), undefined);
});

test('keys that cannot be opened are kept, and quitting never empties the file', () => {
    const file = path.join(folder(), 'credentials.enc');
    new KeyStore(file, vault()).set('groqApiKey', 'precious');
    const original = fs.readFileSync(file);
    const denied = new KeyStore(file, vault({ decryptString: () => { throw new Error('denied'); } }));
    assert.equal(denied.get('groqApiKey'), undefined);
    denied.set('sttLanguage', 'german');
    assert.deepEqual(fs.readFileSync(`${file}.unreadable`), original);

    const keys = new KeyStore(file, vault());
    keys.forget();
    keys.set('sttLanguage', 'french');
    assert.equal(new KeyStore(file, vault()).get('sttLanguage'), 'german');
});

test('a readable copy of the keys is removed once they are encrypted', () => {
    const file = path.join(folder(), 'credentials.enc');
    new KeyStore(file, vault({ isEncryptionAvailable: () => false })).set('groqApiKey', 'k');
    assert.ok(fs.existsSync(`${file}.json`));
    const keys = new KeyStore(file, vault());
    assert.equal(keys.get('groqApiKey'), 'k');
    keys.set('sttLanguage', 'german');
    new KeyStore(file, vault());
    assert.ok(!fs.existsSync(`${file}.json`));
});

test('own AI services: add, change, delete', () => {
    const keys = new KeyStore(path.join(folder(), 'c'), vault());
    const service = { id: '1', name: 'Mine', curlCommand: 'curl x', responsePath: 'a' };
    keys.saveCurlProvider(service);
    keys.saveCurlProvider({ ...service, name: 'Mine 2' });
    assert.deepEqual(keys.get('curlProviders').map(p => p.name), ['Mine 2']);
    keys.deleteProvider('1');
    assert.deepEqual(keys.get('curlProviders'), []);
});

test('settings are kept, and a damaged file is set aside', () => {
    const file = path.join(folder(), 'settings.json');
    new SettingsFile(file).set('autoAnswer', false);
    assert.equal(new SettingsFile(file).get('autoAnswer'), false);
    fs.writeFileSync(file, '{"autoAnswer": fal');
    assert.equal(new SettingsFile(file).get('autoAnswer'), undefined);
    assert.ok(fs.existsSync(`${file}.unreadable`));
});

// ---- Shortcuts, calendar, pace ----

test('saved shortcuts replace the defaults; junk is ignored', () => {
    const list = withSaved([{ id: 'answer:short', accelerator: 'F6' }, { id: 'gone:one', accelerator: 'F7' }, null, { id: 'auto:toggle' }]);
    assert.equal(list.length, defaultShortcuts().length);
    assert.equal(list.find(s => s.id === 'answer:short')!.accelerator, 'F6');
    assert.equal(list.find(s => s.id === 'answer:short')!.defaultAccelerator, 'CommandOrControl+Alt+S');
    assert.equal(list.find(s => s.id === 'auto:toggle')!.accelerator, 'CommandOrControl+Alt+A');
    assert.equal(new Set(list.map(s => s.id)).size, 21);
});

test('calendar: which events count, their link and people', () => {
    const at = (time: string) => ({ dateTime: `2026-01-02T${time}:00Z` });
    const events = toEvents([
        { id: 'day', start: { date: '2026-01-02' }, end: { date: '2026-01-03' } },
        { id: 'tiny', start: at('10:00'), end: at('10:04') },
        { id: 'ok', summary: 'Sync', start: at('10:00'), end: at('10:30'), description: 'See https://docs.google.com/x or <a href="https://us02web.zoom.us/j/1">join</a>',
            attendees: [{ email: 'me@x.com', self: true }, { email: 'ana@x.com' }] },
    ]);
    assert.deepEqual(events.map(e => [e.id, e.title, e.link]), [['ok', 'Sync', 'https://us02web.zoom.us/j/1']]);
    assert.deepEqual(events[0].attendees, [{ email: 'ana@x.com', name: 'ana' }]);
    assert.equal(meetingLink('https://zoom.us.evil.com/j/1'), undefined);
    const start = Date.parse('2026-01-02T10:00:00Z');
    assert.deepEqual(reminders(events, start - 300_000).map(r => r.waitMs), [180_000]);
    assert.equal(reminders(events, start - 60_000).length, 0);
});

test('requests over the limit wait, and closing lets them go', async () => {
    const pace = new Pace(2);
    await pace.acquire();
    await pace.acquire();
    let third = false;
    const waiting = pace.acquire().then(() => { third = true; });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(third, false);
    pace.destroy();
    await waiting;
    assert.equal(third, true);
});
