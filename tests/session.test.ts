import test from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerNews } from '../electron/api';
import { releaseNotes } from '../electron/app/releaseNotes';
import type { AnswerAI } from '../electron/answers/writer';
import { Answers } from '../electron/session/Answers';
import { BEING_WRITTEN, MeetingSaver } from '../electron/session/saveMeeting';
import { spokenRequest } from '../electron/session/spokenRequest';
import { Talk } from '../electron/session/Talk';
import { MeetingStore } from '../electron/storage/MeetingStore';

const { DatabaseSync } = require('node:sqlite');

test('the talk keeps finished lines, and the words still coming in at the end', () => {
    const talk = new Talk(0);
    talk.hear('interviewer', 'Tell me about', false, 900);
    talk.hear('interviewer', 'Tell me about yourself.', true, 1000);
    talk.hear('interviewer', 'tell me about', false, 1500); // a late repeat of the same words
    talk.hear('user', 'Sure', false, 1600);
    assert.deepEqual(talk.since(0).map(t => t.text), ['Tell me about yourself.']);
    talk.hear('interviewer', 'And your', false, 4000);
    assert.deepEqual(talk.transcript().map(l => l.text), ['Tell me about yourself.', 'And your']);
    assert.deepEqual(talk.since(2000).map(t => t.text), ['And your']);
});

test('the last question wins over the small talk after it', () => {
    const talk = new Talk(0);
    assert.equal(talk.lastFromThem(), null);
    talk.hear('interviewer', 'What is a deadlock?', true, 1);
    talk.hear('user', 'Hmm.', true, 2);
    talk.hear('interviewer', 'Take your time.', true, 3);
    assert.equal(talk.lastFromThem(), 'What is a deadlock?');
});

test('starting over hides the past from the AI but not from the saved meeting', () => {
    const talk = new Talk(0);
    talk.hear('interviewer', 'Old question?', true, 10);
    talk.answered('Old answer', 20, { type: 'assist', answer: 'Old answer' });
    talk.startOver(30);
    assert.deepEqual([talk.since(0, true), talk.before(100), talk.lastAnswer, talk.lastFromThem()], [[], [], undefined, null]);
    assert.equal(talk.transcript().length, 1);
    assert.equal(talk.uses.length, 1);
});

test('only a sentence that is nothing but a request changes the answer', () => {
    assert.equal(spokenRequest('Okay, make it shorter please.'), 'shorten');
    assert.equal(spokenRequest('Can you make it a bit longer'), 'expand');
    assert.equal(spokenRequest('Make it sound more casual.'), 'Make it sound more casual');
    assert.equal(spokenRequest('Eagle, simplify that'), 'Say it in simpler words');
    for (const talk of ['Let me give you an example from my last job', 'We had to make it shorter for the client', 'I can expand on that later', '']) {
        assert.equal(spokenRequest(talk), null, talk);
    }
});

type Asked = { message: string; pictures?: string[]; system?: string };
function setUp(answer: (asked: Asked) => AsyncIterable<string> = async function* () { yield 'Say '; yield 'this.'; }) {
    let now = 1_000_000;
    const asked: Asked[] = [], news: AnswerNews[] = [], failed: string[] = [];
    const ai: AnswerAI = {
        async *streamChat(message, pictures, _context, system) { const a = { message, pictures, system }; asked.push(a); yield* answer(a); },
    };
    const talk = new Talk(now);
    const answers = new Answers(() => talk, {
        ai, tell: n => news.push(n), failed: p => failed.push(p), now: () => now, meetingType: () => 'interview',
        background: { profile: () => 'RESUME: Asha', documents: () => '', wholeDocuments: () => '', allDocuments: () => 'REFERENCE MATERIAL: launch on 4 May' },
    });
    return { talk, answers, asked, news, failed, pass: (ms: number) => { now += ms; return now; }, now: () => now };
}

test('answer now uses the last question, streams the text and remembers it', async () => {
    const { talk, answers, asked, news, now } = setUp();
    talk.hear('interviewer', 'What is a deadlock?', true, now());
    assert.equal(await answers.live({}), 'Say this.');
    assert.match(asked[0].message, /QUESTION TO ANSWER NOW.*What is a deadlock\?/);
    assert.match(asked[0].message, /QUESTION TYPE: Technical/);
    assert.deepEqual(news, [
        { type: 'piece', kind: 'answer', text: 'Say ' }, { type: 'piece', kind: 'answer', text: 'this.' },
        { type: 'finished', kind: 'answer', text: 'Say this.' },
    ]);
    assert.deepEqual([talk.uses[0].type, talk.uses[0].question, talk.uses[0].answer], ['assist', 'What is a deadlock?', 'Say this.']);
});

test('a chat message that asks nothing stays invisible; a real one shows from its first word', async () => {
    for (const [pieces, shows] of [
        [['NOTH', 'ING'], false], [['Nothing.'], false],
        [['No', ', I have not used it.'], true], [['Nothing', ' beats a test.'], true], [['Sure'], true],
    ] as const) {
        const { talk, answers, news } = setUp(async function* () { yield* pieces; });
        let begun = 0;
        const text = pieces.join('');
        assert.equal(await answers.live({ question: 'New message in the chat', pictures: ['/chat.png'], guide: 'g', quiet: { begin: () => { begun++; assert.equal(news.length, 0); } } }), shows ? text : null, text);
        assert.equal(begun, shows ? 1 : 0, text);
        assert.equal(news.filter(n => n.type === 'piece').map(n => (n as { text: string }).text).join(''), shows ? text : '', text);
        assert.equal(talk.uses.length, shows ? 1 : 0);
    }
});

test('a chat message waits for the answer that is being written, and a spoken question does not drop it', async () => {
    let release = () => {};
    const gate = new Promise<void>(done => { release = done; });
    const { answers, news } = setUp(async function* ({ pictures }) {
        if (pictures) { yield 'From the chat'; return; }
        yield 'Spoken '; await gate; yield 'answer';
    });
    const chat = () => answers.live({ question: 'New message in the chat', pictures: ['/chat.png'], quiet: { begin: () => {} } });
    const spoken = answers.live({ question: 'Why us?' });
    const fromChat = chat();
    await new Promise(done => setTimeout(done, 5));
    assert.deepEqual(news.map(n => (n as { text: string }).text), ['Spoken ']);
    release();
    assert.equal(await spoken, 'Spoken answer');
    assert.equal(await fromChat, 'From the chat');
});

test('ending the meeting drops a chat answer, and a failure is shown', async () => {
    const ended = setUp();
    const late = ended.answers.live({ question: 'chat', pictures: ['/c.png'], quiet: { begin: () => assert.fail() } });
    ended.answers.cancel();
    assert.equal(await late, null);
    assert.equal(ended.news.length, 0);

    const broken = setUp(async function* () { throw new Error('offline'); });
    assert.equal(await broken.answers.live({ question: 'chat', pictures: ['/c.png'], quiet: { begin: () => {} } }), null);
    assert.equal(broken.news[0].type, 'problem');
});

test('"Remind me" compares the documents with everything said, not only the last minutes', async () => {
    const { talk, answers, asked, news, pass, now } = setUp();
    for (let i = 1; i <= 30; i++) { talk.hear(i % 2 ? 'interviewer' : 'user', `point ${i}`, true, now()); pass(60_000); }
    await answers.remind();
    assert.match(asked[0].message, /launch on 4 May/);
    assert.match(asked[0].message, /point 1\n[^]*point 30/);
    assert.match(asked[0].system!, /what they are forgetting/);
    assert.deepEqual(news.at(-1), { type: 'finished', kind: 'remind', text: 'Say this.' });
});

test('a double press gives one answer; later the same question can be asked again', async () => {
    const { answers, asked, pass } = setUp();
    await answers.live({ question: 'Why us?' });
    assert.equal(await answers.live({ question: 'Why us?' }), null);
    pass(4000);
    await answers.live({ question: 'Why us?' });
    assert.equal(asked.length, 2);
    assert.match(asked[1].message, /EARLIER ANSWERS[^]*Say this\./);
});

test('without a question there is nothing to answer, but a picture is enough', async () => {
    const { answers, asked, news } = setUp();
    assert.equal(await answers.live({}), null);
    assert.deepEqual([asked.length, news[0].type], [0, 'problem']);
    await answers.live({ pictures: ['/a.png'] });
    assert.deepEqual(asked[0].pictures, ['/a.png']);
    assert.match(asked[0].message, /attached picture/);
});

test('a newer question stops the older answer without leaving anything behind', async () => {
    let release = () => { };
    const { talk, answers, news } = setUp(async function* (a) {
        if (/First/.test(a.message)) { yield 'one '; await new Promise<void>(r => { release = r; }); yield 'late'; } else yield 'two';
    });
    const first = answers.live({ question: 'First?' });
    await new Promise(r => setTimeout(r, 5));
    const second = answers.live({ question: 'Second?' });
    release();
    assert.deepEqual(await Promise.all([first, second]), [null, 'two']);
    assert.ok(!news.some(n => n.text === 'late'));
    assert.deepEqual(talk.uses.map(u => u.answer), ['two']);
});

test('a failure is told once in plain words, also to the practice report', async () => {
    const { answers, news, failed, talk } = setUp(async function* () { throw Object.assign(new Error('nope'), { status: 401 }); });
    assert.equal(await answers.live({ question: 'Why?' }), null);
    assert.equal(news.length, 1);
    assert.match(news[0].text, /key was refused/);
    assert.equal(failed.length, 1);
    assert.equal(talk.uses.length, 0);
});

test('changing, a recap and questions to ask', async () => {
    const { talk, answers, asked, news, now } = setUp();
    await answers.change('shorten');
    await answers.recap();
    assert.deepEqual(news.map(n => n.type), ['problem', 'problem']);
    talk.hear('interviewer', 'We ship on Friday.', true, now());
    await answers.live({ question: 'When do we ship?' });
    answers.heardMe('make it shorter');
    await new Promise(r => setTimeout(r, 5));
    assert.match(asked[1].message, /ANSWER ON SCREEN:\nSay this\.[^]*REQUEST:\nshorten/);
    await answers.recap();
    await answers.questions();
    assert.match(asked[2].message, /We ship on Friday/);
    assert.deepEqual(talk.uses.map(u => u.type), ['assist', 'followup', 'followup', 'followup_questions']);
});

test('a typed question gets the background and older parts; a spoken one only its instructions', async () => {
    const { talk, answers, asked, now, pass } = setUp();
    talk.hear('interviewer', 'The budget for the Falcon project is forty thousand euro.', true, now());
    pass(300_000);
    talk.hear('interviewer', 'Let us move on.', true, now());
    await answers.live({ question: 'Shall we?' });
    await answers.ask({ text: 'What was the Falcon budget?' });
    assert.match(asked[1].message, /EARLIER IN THIS CONVERSATION[^]*forty thousand[^]*move on[^]*Question: Shall we\?\nEagle: Say this\.[^]*QUESTION:\nWhat was/);
    assert.match(asked[1].system!, /RESUME: Asha/);
    await answers.ask({ text: 'How many?', instructions: 'Two sentences.' });
    assert.equal(asked[2].system, 'Two sentences.');
    assert.doesNotMatch(asked[2].message, /forty thousand/);
});

function savedTalk() {
    const talk = new Talk(Date.now() - 65_000);
    for (const [side, text] of [['interviewer', 'Hello.'], ['user', 'Hi.'], ['interviewer', 'We hire in May.']] as const) talk.hear(side, text, true, Date.now());
    return talk;
}
const notes = '{"overview":"Hiring call","keyPoints":["May"],"actionItems":[]}';

test('a meeting is saved at once, and gets its name and notes later', async () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    let changes = 0;
    const saver = new MeetingSaver(store, { write: async system => (/JSON/.test(system) ? notes : '"Hiring in May"') }, () => changes++);
    const { notes: written } = saver.save(savedTalk(), {}, Date.now(), 'm');
    assert.deepEqual([store.find('m')!.title, store.find('m')!.transcript!.length, store.unfinished().length], [BEING_WRITTEN, 3, 1]);
    await written;
    const meeting = store.find('m')!;
    assert.deepEqual([meeting.title, meeting.duration, meeting.detailedSummary!.overview, meeting.isProcessed], ['Hiring in May', '1:05', 'Hiring call', true]);
    assert.equal(changes, 2);
});

test('a failing AI service costs the notes only, until the next start', async () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    const off = new MeetingSaver(store, { write: async () => { throw new Error('offline'); } }, () => { });
    await off.save(savedTalk(), {}, Date.now(), 'm').notes;
    assert.match(store.find('m')!.title, /^Meeting at /);
    const on = new MeetingSaver(store, { write: async system => (/JSON/.test(system) ? notes : 'Hiring in May') }, () => { });
    await on.finishOld();
    assert.deepEqual([store.find('m')!.title, store.unfinished().length, store.find('m')!.transcript!.length], ['Hiring in May', 0, 3]);
});

test('a name from the calendar or from the person stays; too short a meeting is not saved', async () => {
    const store = new MeetingStore(new DatabaseSync(':memory:'));
    const saver = new MeetingSaver(store, { write: async system => { if (/JSON/.test(system)) { store.rename('b', 'Mine'); return notes; } return 'Other'; } }, () => { });
    await saver.save(savedTalk(), { title: 'Weekly', calendarEventId: 'e1' }, Date.now(), 'a').notes;
    await saver.save(savedTalk(), {}, Date.now(), 'b').notes;
    assert.deepEqual([store.find('a')!.title, store.find('a')!.source, store.find('b')!.title], ['Weekly', 'calendar', 'Mine']);
    saver.save(new Talk(Date.now()), {}, Date.now(), 'c');
    assert.equal(store.find('c'), null);
});

test('release notes become short lists', () => {
    const body = "# Eagle 1.2\n\nHello\n\n## What's New\n- **Telugu** answers\n* A [guide](https://x.y)\n\n## Fixes\n- `snake_case` stays\n";
    assert.deepEqual(releaseNotes(body), [
        { title: "What's New", items: ['Telugu answers', 'A guide'] },
        { title: 'Fixes', items: ['snake_case stays'] },
    ]);
    assert.deepEqual(releaseNotes(''), []);
});

test('what the user said long ago still counts for the next answer', async () => {
    const { talk, answers, asked, pass, now } = setUp();
    talk.hear('interviewer', 'Why did you leave Acme?', true, now());
    talk.hear('user', 'I left because the team was moved to Berlin and I wanted to stay here.', true, now());
    pass(20 * 60_000);
    talk.hear('interviewer', 'Would you move for a job?', true, now());
    await answers.live({ question: 'Would you move for a job?' });
    const { message, system } = asked[0];
    assert.match(message, /EARLIER IN THIS MEETING:\n[^]*Me: I left because the team was moved to Berlin[^]*CONVERSATION:\nThem: Would you move/);
    assert.match(system!, /What Me said counts most/);

    // A long meeting: the user's own answers stay, small talk goes
    for (let i = 0; i < 400; i++) { talk.hear(i % 2 ? 'user' : 'interviewer', i % 2 ? 'Yeah, sure.' : `Something about topic ${i} that nobody will need again later on.`, true, now()); pass(1000); }
    pass(5 * 60_000);
    await answers.live({ question: 'And Berlin?' });
    assert.match(asked[1].message, /Me: I left because/);
    assert.ok(asked[1].message.length < 14_000, String(asked[1].message.length));
});

test('something new on the screen does not drop the answer to what was just said', async () => {
    const { answers } = setUp(async function* () { await new Promise(done => setTimeout(done, 5)); yield 'Here is how.'; });
    const quiet = (lane: 'heard' | 'seen') => ({ lane, begin: () => {} });
    const heard = answers.live({ question: 'We need a filter.', quiet: quiet('heard') });
    const seen = answers.live({ question: 'chat', pictures: ['/a.png'], quiet: quiet('seen') });
    assert.deepEqual(await Promise.all([heard, seen]), ['Here is how.', 'Here is how.']);
});
