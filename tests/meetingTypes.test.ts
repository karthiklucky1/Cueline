import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEETING_TYPES, meetingPrompt, toMeetingType } from '../electron/meeting/meetingTypes';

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
