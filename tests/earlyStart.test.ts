import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI } from '../electron/ai/AI';
import { askChatGpt, askClaude, askGemini, warmChatGpt, warmClaude, warmGemini } from '../electron/ai/cloud';
import { EarlyStart } from '../electron/session/EarlyStart';
import { forTimeField, interviewText } from '../src/home/meetingText';

const AT = '2026-12-28T15:00:00.000Z';
const minutes = (n: number) => Date.parse(AT) + n * 60_000;

async function warmed(now: number, startsAt: string | null | undefined, inMeeting = false): Promise<number> {
  let times = 0;
  await new EarlyStart({ inMeeting: () => inMeeting, startsAt: () => startsAt, warm: async () => { times++; return true; }, now: () => now }).check();
  return times;
}

test('Eagle gets ready from ten minutes before the interview until a little after it began', async () => {
  assert.equal(await warmed(minutes(-11), AT), 0);
  assert.equal(await warmed(minutes(-10), AT), 1);
  assert.equal(await warmed(minutes(14), AT), 1);
  assert.equal(await warmed(minutes(16), AT), 0);
});

test('without a time only a running meeting counts', async () => {
  assert.equal(await warmed(minutes(0), undefined), 0);
  assert.equal(await warmed(minutes(0), null), 0);
  assert.equal(await warmed(minutes(0), 'not a time'), 0);
  assert.equal(await warmed(minutes(0), null, true), 1);
});

test('a service that fails to get ready does not stop anything', async () => {
  await new EarlyStart({ inMeeting: () => true, startsAt: () => null, warm: async () => { throw new Error('offline'); } }).check();
});

test('Claude gets ready with exactly what the real question will send, and writes nothing', async () => {
  const sent: any[] = [];
  const client = { messages: { create: async (body: any) => { sent.push(body); return (async function* () {})(); } } };
  const system = 'x'.repeat(5000);
  await warmClaude(client, 'claude-sonnet-5-6', system);
  for await (const _ of askClaude(client, { model: 'claude-sonnet-5-6', system, message: 'Why?', pictures: [] })) ;
  const [early, real] = sent;
  assert.equal(early.max_tokens, 0);
  assert.equal(early.stream, undefined, 'the service refuses a stream without tokens');
  for (const part of ['model', 'system', 'output_config']) assert.deepEqual(early[part], real[part], part);
  assert.equal(real.system[0].cache_control.type, 'ephemeral');

  await warmClaude(client, 'claude-sonnet-5-6', 'short');
  assert.equal(sent.length, 2, 'too short to be kept');
});

test('ChatGPT and Gemini get the same start early as with the real question', async () => {
  const system = 'x'.repeat(5000);
  const sent: any[] = [];
  const stream = async (body: any) => { sent.push(body); return (async function* () {})(); };
  const gpt = { chat: { completions: { create: stream } } };
  await warmChatGpt(gpt, 'gpt-6.3-astra', system);
  for await (const _ of askChatGpt(gpt, { model: 'gpt-6.3-astra', system, message: 'Why?', pictures: [] })) ;
  assert.deepEqual(sent[0].messages, [sent[1].messages[0]]);
  assert.equal(sent[0].reasoning_effort, sent[1].reasoning_effort);
  assert.ok(sent[0].max_completion_tokens <= 16);

  const gemini = { models: { generateContent: stream, generateContentStream: stream } };
  await warmGemini(gemini, 'gemini-3.8-flash', system);
  for await (const _ of askGemini(gemini, { model: 'gemini-3.8-flash', system, message: 'Why?', pictures: [] })) ;
  const { maxOutputTokens, ...early } = sent[2].config;
  assert.equal(maxOutputTokens, 1);
  assert.deepEqual(early, sent[3].config);
});

function aiWith({ groqFirst = false, model = 'claude-sonnet-5-6' } = {}) {
  const warm: [string, string][] = [];
  const asked: string[] = [];
  const ai = new AI(
    { key: s => `${s}-key`, ownServices: () => [], language: () => 'Telugu', groqFirst: () => groqFirst },
    {
      connect: service => ({ raw: null, ask: async function* (r) { asked.push(r.system); yield 'ok'; }, ...(service !== 'groq' && { warm: async (m: string, s: string) => { warm.push([m, s]); } }) }),
      listModels: async () => [], readPicture: async () => ({ type: '', base64: '' }),
      askOllama: async function* () { yield 'local'; }, askOwnService: async () => 'own',
    });
  ai.model = model;
  return { ai, warm, asked };
}

test('only the service that will answer gets the resume early', async () => {
  const { ai, warm, asked } = aiWith();
  assert.equal(await ai.warm('Rules and resume'), true);
  for await (const _ of ai.streamChat('Why?', [], undefined, 'Rules and resume')) ;
  assert.deepEqual(warm, [['claude-sonnet-5-6', asked[0]]]);

  for (const other of [aiWith({ groqFirst: true }), aiWith({ model: 'openai/gpt-oss-120b' }), aiWith({ model: 'ollama-llama3' })]) {
    assert.equal(other.ai.readsAhead, false);
    assert.equal(await other.ai.warm('Rules and resume'), false);
    assert.deepEqual(other.warm, []);
  }
});

test('the interview time is shown until a quarter of an hour after it began', () => {
  const now = new Date(2026, 11, 28, 10, 0);
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
  assert.match(interviewText(at(28, 15), now), /^Today, 3:00/);
  assert.match(interviewText(at(29, 9, 30), now), /^Tomorrow, 9:30/);
  assert.match(interviewText(at(31, 9), now), /^Thursday, December 31, 9:00/);
  assert.match(interviewText(at(28, 9, 50), now), /^Today/);
  assert.equal(interviewText(at(28, 9, 40), now), '');
  assert.equal(interviewText(null, now), '');
  assert.equal(forTimeField(new Date(2026, 11, 28, 15, 5)), '2026-12-28T15:05');
});
