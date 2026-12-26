import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_TYPE, MEETING_TYPES, agentOf, meetingPrompt, toMeetingType } from '../electron/meeting/meetingTypes';
import { currentInfo, infoText, toMeetingInfo } from '../electron/meeting/meetingInfo';

test('unknown or missing meeting types fall back to interview', () => {
  assert.equal(toMeetingType(undefined), 'interview');
  assert.equal(toMeetingType('party'), 'interview');
  assert.equal(toMeetingType('board'), 'board');
});

test('interviews keep their own prompt; every other type has a different format', () => {
  assert.equal(meetingPrompt('interview'), null);
  const others = MEETING_TYPES.filter(t => t !== 'interview').map(t => meetingPrompt(t));
  assert.ok(others.every(p => p && p.includes('Never invent')));
  assert.equal(new Set(others).size, others.length);
});

test('each agent has its own kinds of meeting', () => {
  assert.deepEqual(MEETING_TYPES.filter(t => agentOf(t) === 'interview'), ['interview', 'coding']);
  assert.deepEqual(MEETING_TYPES.filter(t => agentOf(t) === 'work'), ['work', 'presentation', 'board']);
  for (const agent of ['interview', 'work'] as const) assert.equal(agentOf(FIRST_TYPE[agent]), agent);
});

test('at work the user is a colleague, not a candidate', () => {
  const prompt = meetingPrompt('work')!;
  assert.match(prompt, /This is not an interview/);
  assert.match(prompt, /Never promise a date, a price/);
});

test('what was typed about a meeting: any field may be empty, and it is forgotten after a day and a half', () => {
  const saved = { title: 'Weekly call', topic: '', points: 'Ask about the budget', at: '2026-12-28T20:00:00.000Z' };
  const hours = (n: number) => Date.parse(saved.at) + n * 3_600_000;
  const text = infoText(currentInfo(saved, hours(20)));
  assert.match(text, /^TODAY'S MEETING.*\nMeeting: Weekly call\nWhat the user wants to say or not forget:\nAsk about the budget$/);
  assert.equal(infoText(currentInfo(saved, hours(37))), '');
  assert.equal(infoText(currentInfo(undefined, 0)), '');
  assert.deepEqual(toMeetingInfo({ title: ' a ', topic: 5, points: null }), { title: 'a', topic: '5', points: '' });
});
