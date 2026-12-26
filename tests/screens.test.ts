import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPress, isPressed, isSafe, keyCaps, type KeyPress } from '../src/keys/keys';
import { availableModels, readableName } from '../src/models/models';
import { EMPTY, heard, next, shown, wholeText, type Event } from '../src/meeting/session';
import { answerOf, asText, byDay, dayName, findMeetings, nextEvent, withoutMarks } from '../src/home/meetingText';

const MAC = true, WINDOWS = false;
const press = (key: string, code: string, held: Partial<KeyPress> = {}): KeyPress =>
    ({ key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held });

test('the same shortcut is ⌘ on a Mac and Ctrl on Windows', () => {
    const keys = 'CommandOrControl+Shift+H';
    assert.deepEqual(keyCaps(keys, MAC), ['⇧', '⌘', 'H']);
    assert.deepEqual(keyCaps(keys, WINDOWS), ['Ctrl', 'Shift', 'H']);
    assert.ok(isPressed(press('H', 'KeyH', { metaKey: true, shiftKey: true }), keys, MAC));
    assert.ok(isPressed(press('H', 'KeyH', { ctrlKey: true, shiftKey: true }), keys, WINDOWS));
    assert.ok(!isPressed(press('H', 'KeyH', { ctrlKey: true, shiftKey: true }), keys, MAC));
    assert.ok(!isPressed(press('h', 'KeyH', { ctrlKey: true }), keys, WINDOWS));
});

test('arrow keys, and characters changed by Option or Shift, still match', () => {
    assert.ok(isPressed(press('ArrowUp', 'ArrowUp', { metaKey: true }), 'CommandOrControl+Up', MAC));
    assert.ok(isPressed(press('ß', 'KeyS', { metaKey: true, altKey: true }), 'CommandOrControl+Alt+S', MAC));
    assert.ok(isPressed(press('!', 'Digit1', { ctrlKey: true, shiftKey: true }), 'CommandOrControl+Shift+1', WINDOWS));
    assert.ok(!isPressed(press('a', 'KeyA'), '', MAC), 'a shortcut that is switched off never matches');
});

test('recorded keys can be saved and pressed again', () => {
    for (const p of [press('ArrowLeft', 'ArrowLeft', { ctrlKey: true }), press(' ', 'Space', { altKey: true }), press('k', 'KeyK', { ctrlKey: true, altKey: true }), press('+', 'Equal', { ctrlKey: true, shiftKey: true })]) {
        const saved = fromPress(p, WINDOWS);
        assert.ok(saved && isPressed(p, saved, WINDOWS), String(saved));
    }
    assert.equal(fromPress(press('Control', 'ControlLeft', { ctrlKey: true }), WINDOWS), null);
    assert.ok(!isSafe('A') && !isSafe('Shift+A') && isSafe('F5') && isSafe('Alt+A'));
});

test('models are listed only for the keys that are saved', () => {
    const list = availableModels({ ai: { groq: true, claude: false, gemini: false, openai: false }, extraModels: { claude: 'claude-x', groq: 'my_new-model' } }, [{ id: 'c1', name: 'Work' }], ['llama3:8b']);
    assert.deepEqual(list.map(m => m.id), ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'my_new-model', 'c1', 'ollama-llama3:8b']);
    assert.equal(list[2].name, 'My New Model');
    assert.equal(readableName('claude-sonnet-5-6'), 'Claude Sonnet 5.6');
    assert.deepEqual(availableModels(null), []);
});

test('meetings are grouped by day, newest first', () => {
    const now = new Date(2026, 2, 9, 9), at = (day: number, hour: number) => ({ date: new Date(2026, 2, day, hour).toISOString() });
    assert.deepEqual(byDay([at(7, 10), at(9, 8), at(8, 23), at(9, 1)], now).map(d => [d.day, d.meetings.length]), [['Today', 2], ['Yesterday', 1], ['Saturday, March 7', 1]]);
    assert.equal(dayName('Today', now), 'Earlier', 'an old date that cannot be read');
    assert.match(dayName(new Date(2025, 0, 5).toISOString(), now), /2025/);
});

test('the next event is the one starting within the hour', () => {
    const now = Date.now(), at = (minutes: number) => ({ startTime: new Date(now + minutes * 60_000).toISOString() });
    assert.equal(nextEvent([at(90), at(-10)], now), undefined);
    const soon = at(10);
    assert.equal(nextEvent([at(40), soon], now), soon);
});

test('a meeting as text leaves out answers from the transcript and reads both answer formats', () => {
    const meeting: any = {
        title: 'Sync', summary: 'short', detailedSummary: { overview: 'We met.', keyPoints: ['A'], actionItems: [] },
        transcript: [{ speaker: 'interviewer', text: 'Hi', timestamp: 0 }, { speaker: 'assistant', text: 'Say hi', timestamp: 0 }, { speaker: 'user', text: 'Hello', timestamp: 0 }],
        usage: [{ type: 'chat', timestamp: 0, question: 'Why?', answer: ['one', 'two'] }],
    };
    assert.equal(asText(meeting, 'notes'), 'We met.\n\nKey points\n- A');
    assert.match(asText(meeting, 'transcript'), /Them: Hi\n.*Me: Hello$/);
    assert.equal(asText(meeting, 'answers'), 'Q: Why?\nA: one\ntwo');
    assert.equal(answerOf({ type: 'followup_questions', timestamp: 0, items: ['x'] }), '- x');
});

test('search needs every word, in any order', () => {
    const all = [{ title: 'Budget review' }, { title: 'Weekly', summary: 'review of hiring' }];
    assert.deepEqual(findMeetings(all, 'review budget').map(m => m.title), ['Budget review']);
    assert.equal(findMeetings(all, 'review').length, 2);
    assert.equal(findMeetings(all, '  ').length, 0);
});

// The meeting window
const play = (...events: Event[]) => events.reduce(next, EMPTY);
const q = (question: string): Event => ({ type: 'asked', label: 'Question', question });
const piece = (text: string, kind = 'answer'): Event => ({ type: 'piece', kind, text });

test('an answer is written under the question it belongs to', () => {
    const s = play(q('What is Kafka?'), piece('A '), piece('log.'), { type: 'finished', kind: 'answer', text: 'A log.' });
    assert.equal(s.cards.length, 1);
    assert.deepEqual(s.cards[0].parts, [{ kind: 'answer', text: 'A log.', writing: false }]);
});

test('a second answer gets its own card, and shorter versions stay with the first', () => {
    const s = play(q('What is Kafka?'), piece('A log.'), { type: 'finished', kind: 'answer' }, piece('Log.', 'shorten'), { type: 'finished', kind: 'shorten' }, piece('Next'));
    assert.deepEqual(s.cards.map(c => c.parts.map(p => p.kind)), [['answer', 'shorten'], ['answer']]);
});

test('a problem stops the writing and is shown, but never copied', () => {
    const s = play(q('Why?'), piece('Because'), { type: 'problem', text: 'No key' });
    assert.ok(s.cards[0].parts.every(p => !p.writing));
    assert.equal(wholeText(s.cards[0]), 'Because');
});

test('a repeated question brings its card back, and a new question moves on', () => {
    let s = play(q('What is Kafka used for?'), piece('Events'), q('Tell me about yourself'), piece('I am'), { type: 'repeated', question: 'What is Kafka used for?' });
    assert.equal(shown(s), 0);
    assert.ok(s.again);
    s = next(s, q('Why this company?'));
    assert.equal(shown(s), 2);
    assert.ok(!s.again);
});

test('going back to the newest answer follows new ones again', () => {
    const s = play(q('one'), q('two'), { type: 'show', index: 0 });
    assert.equal(shown(s), 0);
    assert.equal(next(s, { type: 'show', index: 1 }).pinned, null);
});

test('unfinished words are replaced, and one turn stays one line', () => {
    const them = (text: string, final: boolean) => ({ speaker: 'interviewer', text, final });
    let l = heard([], them('What is', false), 0);
    l = heard(l, them('What is Kafka?', true), 500);
    l = heard(l, them('And why', false), 1000);
    assert.deepEqual(l.map(x => x.text), ['What is Kafka? And why']);
    l = heard(l, them('Second turn', true), 9000);
    assert.equal(l.length, 2);
    assert.ok(l[0].qtype);
});

test('echo of the speakers in the microphone disappears again', () => {
    let l = heard([], { speaker: 'user', text: 'what is kafka', final: false }, 0);
    l = heard(l, { speaker: 'interviewer', text: 'What is Kafka?', final: true }, 200);
    assert.deepEqual(l.map(x => x.speaker), ['them']);
});

test('the PDF has no marks for bold and code, and code stays as it is', () => {
    assert.equal(withoutMarks("It's **O(n)**.\n```python\nx = a**2 + b**2\n```\nTime is **O(n)**."), "It's O(n).\nx = a**2 + b**2\nTime is O(n).");
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

test('no screen uses a hint or list that the system draws in a window of its own', () => {
  // Those windows can't be kept out of a screen share
  const files = (folder: string): string[] => readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : [];
  });
  for (const file of files('src')) {
    const code = readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /<select\b|<datalist\b/, file);
    assert.doesNotMatch(code, /<(button|div|span|a|p|img|input|section|li)\b[^>]*\stitle=/, file);
  }
});
