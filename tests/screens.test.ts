import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPress, isPressed, isSafe, keyCaps, type KeyPress } from '../src/keys/keys';
import { availableModels, readableName } from '../src/models/models';
import { answerOf, asText, byDay, dayName, findMeetings, nextEvent } from '../src/home/meetingText';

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
    const list = availableModels({ hasGroqKey: true, hasClaudeKey: false, claudePreferredModel: 'claude-x', groqPreferredModel: 'my_new-model' }, [{ id: 'c1', name: 'Work' }], ['llama3:8b']);
    assert.deepEqual(list.map(m => m.id), ['llama-3.3-70b-versatile', 'my_new-model', 'c1', 'ollama-llama3:8b']);
    assert.equal(list[1].name, 'My New Model');
    assert.equal(readableName('gpt-5.3-chat-latest'), 'GPT 5.3');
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
