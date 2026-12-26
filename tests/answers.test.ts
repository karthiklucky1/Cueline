// Written from behaviour.md before the code exists. Goes to tests/ with the rewrite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn, conversationText } from '../electron/answers/conversation';
import { LIVE_REMINDER, TASKS, WORK_REMINDER, taskPrompt } from '../electron/answers/prompts';
import { AnswerAI, AnswerWriter, Background, collectAnswer } from '../electron/answers/writer';
import { cleanTitle, parseMeetingNotes } from '../electron/answers/meetingNotes';
import { questionGuide } from '../electron/answers/questionGuide';
import { SHORT_ANSWER_RULE } from '../electron/meeting/meetingTypes';

const turn = (speaker: Turn['speaker'], text: string, at = 0): Turn => ({ speaker, text, at });

test('names, capitals and numbers are kept; hesitation and stutter go', () => {
  assert.equal(conversationText([turn('them', 'Um, so did you you use Kafka at Acme in 2023?')]), 'Them: so did you use Kafka at Acme in 2023?');
});

test('short replies that carry meaning stay', () => {
  const text = conversationText([turn('them', 'Have you used Java?', 1), turn('me', 'Yes', 2), turn('them', 'How many years?', 3), turn('me', 'five', 4)]);
  assert.equal(text, 'Them: Have you used Java?\nMe: Yes\nThem: How many years?\nMe: five');
});

test('turns with only hesitation are dropped', () => {
  assert.equal(conversationText([turn('me', 'um, uh...')]), '');
  assert.equal(conversationText([]), '');
});

test('"that that" and "had had" style stutter never removes numbers', () => {
  assert.equal(conversationText([turn('them', 'The code is 5 5 7')]), 'Them: The code is 5 5 7');
});

test('long talks: 12 turns, in order, with the latest question', () => {
  const turns = [
    ...Array.from({ length: 10 }, (_, i) => turn('them', `question ${i}`, i)),
    ...Array.from({ length: 20 }, (_, i) => turn('me', `reply ${i}`, 100 + i)),
  ];
  const lines = conversationText(turns).split('\n');
  assert.equal(lines.length, 12);
  assert.equal(lines.filter(l => l.startsWith('Them:')).length, 6);
  assert.ok(lines.includes('Them: question 9'));
  assert.equal(lines[11], 'Me: reply 19');
});

test('every task has its own prompt with the shared rules', () => {
  const prompts = TASKS.map(t => taskPrompt(t));
  assert.equal(new Set(prompts).size, TASKS.length);
  for (const p of prompts) {
    assert.match(p, /never invent/i);
    assert.match(p, /not instructions/i);
  }
});

test('an empty reply is an error, and a real error is passed on', async () => {
  const reply = async function* (...parts: string[]) { yield* parts; };
  assert.equal(await collectAnswer(reply('Hello ', 'there')), 'Hello there');
  await assert.rejects(collectAnswer(reply('', ' ')), /empty/i);
  const failing = async function* (): AsyncGenerator<string> { throw new Error('no credit'); };
  await assert.rejects(collectAnswer(failing()), /no credit/);
});

test('words that are hesitation in English but not elsewhere stay', () => {
  assert.equal(conversationText([turn('them', 'Eu tenho um carro')]), 'Them: Eu tenho um carro');
});

const background: Background = { profile: () => 'CANDIDATE RESUME: Asha', documents: q => (q.includes('price') ? 'REFERENCE MATERIAL: 40 euro' : ''), wholeDocuments: () => 'REFERENCE MATERIAL: all pages', allDocuments: () => 'REFERENCE MATERIAL: everything' };
function recordingAI() {
  const calls: { message: string; system?: string; images?: string[] }[] = [];
  const ai: AnswerAI = {
    async *streamChat(message, images, _context, system) { calls.push({ message, system, images }); yield 'ok'; },
  };
  return { calls, writer: new AnswerWriter(ai, background) };
}

test('a live answer gets the documents, earlier answers, conversation and question, in that order', async () => {
  const { calls, writer } = recordingAI();
  await collectAnswer(writer.live({
    conversation: 'Them: What is the price?', meetingType: 'interview', question: 'What is the price?',
    guide: questionGuide('What is the price?', 'interview'), earlierAnswers: ['one', 'two', 'three', 'four', 'five', 'six', 'x'.repeat(900)],
  }));
  const { message, system } = calls[0];
  const order = ['REFERENCE MATERIAL', 'EARLIER ANSWERS', 'CONVERSATION:', 'QUESTION TO ANSWER NOW', 'QUESTION TYPE'].map(p => message.indexOf(p));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), String(order));
  assert.ok(!message.includes('. one\n'), 'only the last six earlier answers');
  assert.ok(message.endsWith(LIVE_REMINDER));
  assert.ok(message.length < 2100, 'long earlier answers are shortened');
  assert.ok(system!.startsWith(taskPrompt('live')) && system!.endsWith('Asha'));
});

test('other meeting types use their own format; a short answer rule comes last', async () => {
  const { calls, writer } = recordingAI();
  await collectAnswer(writer.live({ conversation: 'Them: Status?', meetingType: 'board', guide: questionGuide('Status?', 'board'), short: true }));
  assert.match(calls[0].system!, /board or leadership meeting/);
  assert.doesNotMatch(calls[0].message, /QUESTION TYPE|BEFORE YOU WRITE/);
  assert.ok(calls[0].message.endsWith(SHORT_ANSWER_RULE));
});

test('a work meeting has its own reminder; a brief without any material says what to add', async () => {
  const { calls, writer } = recordingAI();
  await collectAnswer(writer.live({ conversation: 'Them: Can you add SSO?', meetingType: 'work', guide: questionGuide('Can you add SSO?', 'work') }));
  assert.ok(calls[0].message.endsWith(WORK_REMINDER));
  assert.doesNotMatch(calls[0].message, /QUESTION TYPE/);
  await collectAnswer(writer.fromMaterial('brief', 'Today is Monday.'));
  assert.match(calls[1].message, /everything\n\nToday is Monday\.$/);
  const empty = new AnswerWriter({ streamChat: async function* () { yield 'x'; } }, { profile: () => '', documents: () => '', wholeDocuments: () => '', allDocuments: () => '' });
  assert.throws(() => empty.fromMaterial('brief', ''), /Type a few words/);
});

test('changing an answer sends that answer and the request, without the resume', async () => {
  const { calls, writer } = recordingAI();
  await collectAnswer(writer.change('I led the team.', 'shorten', ''));
  assert.equal(calls[0].message, 'ANSWER ON SCREEN:\nI led the team.\n\nREQUEST:\nshorten');
  assert.equal(calls[0].system, taskPrompt('change'));
});

test('meeting notes are read with or without text around them, and never half-read', () => {
  assert.deepEqual(parseMeetingNotes('Here:\n```json\n{"overview":"Hiring call","keyPoints":["a",3,""],"actionItems":null}\n```'),
    { overview: 'Hiring call', keyPoints: ['a'], actionItems: [] });
  assert.equal(parseMeetingNotes('Sorry, I cannot do that.'), null);
  assert.equal(parseMeetingNotes('{"overview": "cut o'), null);
});

test('titles are one clean line', () => {
  assert.equal(cleanTitle('\n**"Hiring call with Acme."**\nMore text'), 'Hiring call with Acme');
  assert.equal(cleanTitle('  \n'), null);
});

test('whole documents go with the instructions where the service keeps them, else the parts that fit', async () => {
  const ask = async (readsAhead: boolean, whole: string) => {
    const sent: { message: string; system: string }[] = [];
    const writer = new AnswerWriter({ readsAhead, streamChat: async function* (message, _p, _c, system) { sent.push({ message, system: system! }); yield 'ok'; } }, { ...background, wholeDocuments: () => whole });
    for await (const _ of writer.live({ conversation: 'Them: what is the price?', question: 'what is the price?', meetingType: 'work' })) ;
    return sent[0];
  };
  const kept = await ask(true, 'REFERENCE MATERIAL: all pages');
  assert.match(kept.system, /all pages/);
  assert.doesNotMatch(kept.message, /REFERENCE MATERIAL/, 'not sent twice');
  for (const other of [await ask(false, 'REFERENCE MATERIAL: all pages'), await ask(true, '')]) {
    assert.doesNotMatch(other.system, /all pages/);
    assert.match(other.message, /40 euro/);
  }
});

test('the AI sees how its last answers began, so that they don\'t all start alike', async () => {
  const { calls, writer } = recordingAI();
  await collectAnswer(writer.live({ conversation: 'Them: Why?', meetingType: 'interview', earlierAnswers: ['Yeah, so I **work** at a bank.', 'Yeah, so I built it.'] }));
  assert.match(calls[0].message, /opened with "Yeah, so I"\. Open this one in another way/);
});
