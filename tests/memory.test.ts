import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnswerAI, collectAnswer } from '../electron/answers/writer';
import { taskPrompt } from '../electron/answers/prompts';
import { MeetingMemory } from '../electron/memory/MeetingMemory';
import { PastMeeting, aboutOneMeeting, earlierInMeeting } from '../electron/memory/meetingSearch';

const lines = (...said: [string, string][]) => said.map(([speaker, text], i) => ({ speaker, text, timestamp: i }));
const filler = (n: number): [string, string][] => Array.from({ length: n }, (_, i) => [i % 2 ? 'user' : 'interviewer', `Weather remark number ${i} that goes on for a while without saying anything useful at all`]);
const acme: PastMeeting = {
  id: 'a', title: 'Acme pricing', date: '2026-12-20T10:00:00.000Z', overview: 'Talked about the yearly plan.', actionItems: ['Send the quote to Sam'],
  lines: lines(['interviewer', 'What does the yearly plan cost?'], ['user', 'It costs 900 euro.'], ['assistant', 'You could offer a discount.']),
};
const long: PastMeeting = { id: 'b', title: 'Planning', date: '2026-12-21T10:00:00.000Z', lines: lines(...filler(200), ['interviewer', 'The launch moves to March because of the audit'], ...filler(200)) };

function memoryWith(meetings: PastMeeting[], words = 'audit march') {
  const calls: { message: string; system?: string }[] = [];
  let loads = 0; let key = '1';
  const ai: AnswerAI = {
    async *streamChat(message, _images, _context, system) { calls.push({ message, system }); yield system === taskPrompt('words') ? words : 'answer'; },
  };
  const memory = new MeetingMemory({ get: id => meetings.find(m => m.id === id) ?? null, all: () => ({ key, load: () => { loads++; return meetings; } }) }, ai);
  return { memory, calls, loads: () => loads, change: () => { key += '1'; } };
}

test('a normal meeting is sent whole, with who said what and the notes', () => {
  const about = aboutOneMeeting(acme, 'anything')!;
  assert.ok(about.complete);
  for (const part of ['Acme pricing (2026-12-20)', 'Talked about the yearly plan.', 'Send the quote to Sam', 'Them: What does', 'Me: It costs 900 euro.', 'Eagle: You could']) {
    assert.ok(about.text.includes(part), part);
  }
  assert.equal(aboutOneMeeting({ ...acme, lines: [] }, 'x'), null);
});

test('from a long meeting only the parts that fit are sent', () => {
  const about = aboutOneMeeting(long, 'When is the launch?')!;
  assert.ok(about.complete);
  assert.match(about.text, /launch moves to March/);
  assert.ok(about.text.length < 5000, String(about.text.length));
});

test('when the words do not match, other words are tried once', async () => {
  const { memory, calls } = memoryWith([long]);
  await collectAnswer((await memory.askMeeting('b', 'విడుదల ఎప్పుడు?'))!);
  assert.deepEqual(calls.map(c => c.system), [taskPrompt('words'), taskPrompt('memory')]);
  assert.match(calls[1].message, /launch moves to March/);
  assert.ok(calls[1].message.endsWith('QUESTION:\nవిడుదల ఎప్పుడు?'));
});

test('questions over all meetings name the meeting, and the index is reused until something changes', async () => {
  const { memory, calls, loads, change } = memoryWith([long, acme]);
  await collectAnswer((await memory.askAll('yearly plan cost'))!);
  assert.match(calls[0].message, /## Acme pricing \(2026-12-20\)[\s\S]*900 euro/);
  assert.match(calls[0].message, /- Planning \(2026-12-21\)/);
  await collectAnswer((await memory.askAll('launch'))!);
  assert.equal(loads(), 1);
  change();
  await collectAnswer((await memory.askAll('launch'))!);
  assert.equal(loads(), 2);
});

test('nothing recorded means no answer instead of a guess', async () => {
  const { memory, calls } = memoryWith([]);
  assert.equal(await memory.askAll('x'), null);
  assert.equal(await memory.askMeeting('missing', 'x'), null);
  assert.equal(calls.length, 0);
});

test('a failed search for other words does not stop the answer', async () => {
  const ai: AnswerAI = { async *streamChat(_m, _i, _c, system) { if (system === taskPrompt('words')) throw new Error('busy'); yield 'ok'; } };
  const memory = new MeetingMemory({ get: () => long, all: () => ({ key: '', load: () => [long] }) }, ai);
  assert.equal(await collectAnswer((await memory.askMeeting('b', 'zzz'))!), 'ok');
});

test('earlier parts of the running meeting are found, and only when they fit', () => {
  assert.match(earlierInMeeting(long.lines, 'audit'), /launch moves to March/);
  assert.equal(earlierInMeeting(long.lines, 'kubernetes'), '');
  assert.equal(earlierInMeeting([], 'audit'), '');
});
