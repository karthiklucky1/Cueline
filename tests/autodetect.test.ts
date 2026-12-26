import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectContentCue, isLikelyQuestion, isQuestionSentence, questionSimilarity, isRepeatOf, lastSentences } from '../electron/autodetect/questionDetector';
import { AutoAnswerController, AutoTrigger, AutoSkip } from '../electron/autodetect/AutoAnswerController';
import { ChangeDetector, bgraToGray } from '../electron/autodetect/ChangeDetector';

test('real interview questions are detected', () => {
  for (const q of [
    'Can you tell me about yourself?',
    'So how did you handle the caching layer in that project',
    'Walk me through your Volta project.',
    'Tell me about a time you disagreed with your manager.',
    'Okay, so what would you do if the model started hallucinating in production?',
    'Explain the difference between a process and a thread.',
    'Write a function that reverses a linked list.',
    'Have you worked with Kubernetes before?',
    "What's your experience with FastAPI?",
    'Do you have any questions for us?',
  ]) assert.ok(isLikelyQuestion(q), q);
});

test('small talk and check-ins are not answered', () => {
  for (const s of [
    'Okay.', 'Right?', 'Great, thanks.', 'Does that make sense?', 'Can you hear me?',
    'So we are a team of twelve engineers working on payments.',
    'Let me tell you a bit about the role first.', 'Sounds good?', 'Yeah.',
  ]) assert.equal(isLikelyQuestion(s), false, s);
});

test('explanation followed by a question: the question counts', () => {
  const turn = 'We run about two hundred services on AWS. Most of them are in Go. How would you design the rate limiter for them?';
  assert.ok(isLikelyQuestion(turn));
  assert.ok(isQuestionSentence('How would you design the rate limiter for them?'));
});

test('chat and screen cues', () => {
  assert.equal(detectContentCue("I've put the question in the chat."), 'chat');
  assert.equal(detectContentCue('I just pasted a link in chat, can you open it?'), 'chat');
  assert.equal(detectContentCue('Check the chat for the problem.'), 'chat');
  assert.equal(detectContentCue('Let me share my screen.'), 'screen');
  assert.equal(detectContentCue('Take a look at this code and tell me what is wrong.'), 'screen');
  assert.equal(detectContentCue('Can you see my screen?'), 'screen');
  assert.equal(detectContentCue('Tell me about your last project.'), null);
  assert.equal(detectContentCue('We chat a lot as a team.'), null);
});

test('rephrased questions are repeats; different questions are not', () => {
  assert.ok(isRepeatOf('Can you walk me through the Volta project?', 'Tell me about your Volta project.'));
  assert.ok(isRepeatOf('How would you design a rate limiter?', 'So how would you design the rate limiter?'));
  assert.ok(isRepeatOf('What is the time complexity of your solution?', "What's the time complexity of that solution again?"));
  assert.equal(isRepeatOf('Tell me about the Volta caching layer.', 'Tell me about the Volta agent cascade.'), false);
  assert.equal(isRepeatOf('How did you deploy it?', 'How did you test it?'), false);
  assert.ok(questionSimilarity('', 'anything') === 0);
});

// --- controller with a fake clock -------------------------------------------
function harness(quickPauseMs = 1000) {
  let now = 0;
  let pending: { fn: () => void; at: number } | null = null;
  const fired: AutoTrigger[] = [];
  const skipped: AutoSkip[] = [];
  const c = new AutoAnswerController(t => fired.push(t), s => skipped.push(s), {
    pauseMs: 1000,
    quickPauseMs,
    now: () => now,
    setTimer: (fn, ms) => (pending = { fn, at: now + ms }),
    clearTimer: () => { pending = null; },
  });
  const advance = (ms: number) => {
    now += ms;
    if (pending && pending.at <= now) { const p = pending; pending = null; p.fn(); }
  };
  const say = (speaker: 'interviewer' | 'user', text: string, final = true) => c.onTranscript({ speaker, text, final });
  return { c, fired, skipped, advance, say };
}

test('answers after the interviewer pauses on a question', () => {
  const h = harness();
  h.say('interviewer', 'Tell me about a challenging bug you fixed.');
  h.advance(500);
  assert.equal(h.fired.length, 0, 'not before the pause');
  h.advance(600);
  assert.equal(h.fired.length, 1);
  assert.equal(h.fired[0].kind, 'question');
});

test('pause then keeps talking: waits and uses the full question', () => {
  const h = harness();
  h.say('interviewer', 'So we have a lot of legacy data.');
  h.advance(1200); // not a question, nothing fires
  assert.equal(h.fired.length, 0);
  h.say('interviewer', 'How would you', false); // interim: still talking
  h.advance(1500);
  assert.equal(h.fired.length, 0);
  h.say('interviewer', 'How would you migrate it without downtime?');
  h.advance(1100);
  assert.equal(h.fired.length, 1);
  assert.match(h.fired[0].question, /migrate it without downtime/);
});

test('a question while you are still talking is answered, with all of its words', () => {
  const h = harness();
  h.say('interviewer', 'Write a function that checks whether a string is a palindrome.');
  h.advance(300);
  h.say('user', 'Each request takes a token using one atomic script.'); // the end of your last answer
  h.say('interviewer', 'What is its', false);
  h.say('user', 'And that is how it scales.');
  h.say('interviewer', 'What is its time complexity?');
  h.advance(1100);
  assert.equal(h.fired.length, 1);
  assert.match(h.fired[0].question, /palindrome.*time complexity/);
});

test('your reply to small talk starts a new turn', () => {
  const h = harness();
  h.say('interviewer', 'The weather is lovely here.');
  h.advance(1100);
  h.say('user', 'Yes, here it is too.');
  h.say('interviewer', 'How did you get into testing?');
  h.advance(1100);
  assert.doesNotMatch(h.fired[0].question, /weather/);
});

test('your thinking pause does not trigger anything', () => {
  const h = harness();
  h.say('user', 'Let me think about that for a second.');
  h.advance(5000);
  assert.equal(h.fired.length, 0);
});

test('chat cue fires a chat trigger', () => {
  const h = harness();
  h.say('interviewer', "I've dropped the problem in the chat. Take your time.");
  h.advance(1100);
  assert.equal(h.fired.length, 1);
  assert.equal(h.fired[0].kind, 'chat');
});

test('rephrased question is skipped, a new one is answered', () => {
  const h = harness();
  h.say('interviewer', 'Can you walk me through the Volta project?');
  h.advance(1100);
  h.say('interviewer', 'I mean, tell me about your Volta project.');
  h.advance(1100);
  assert.equal(h.fired.length, 1);
  assert.equal(h.skipped.length, 1);
  h.say('interviewer', 'How did you measure hallucination rates?');
  h.advance(1100);
  assert.equal(h.fired.length, 2);
});

test('manual answer counts as answered; turning off stops triggers', () => {
  const h = harness();
  h.say('interviewer', 'How do you handle code reviews?');
  h.c.markAnsweredNow();
  h.advance(2000);
  assert.equal(h.fired.length, 0);
  h.say('interviewer', 'How do you handle code reviews on your team?');
  h.advance(1100);
  assert.equal(h.skipped.length, 1, 'same question as the manual one');
  h.c.setEnabled(false);
  h.say('interviewer', 'What about testing?');
  h.advance(1100);
  assert.equal(h.fired.length, 0);
});

// --- chat area change detection ---------------------------------------------
test('chat area: new message fires once after it settles; small flicker does not', () => {
  const d = new ChangeDetector({ settleMs: 1200 });
  const base = new Uint8Array(400).fill(30);
  const withMessage = base.slice(); withMessage.fill(220, 300, 360); // a new line of text
  const flicker = base.slice(); flicker[5] = 60; // cursor blink

  assert.equal(d.feed(base, 0), 'stable');
  assert.equal(d.feed(flicker, 1500), 'stable');
  assert.equal(d.feed(base, 3000), 'stable');
  assert.equal(d.feed(withMessage, 4500), 'changing');
  assert.equal(d.feed(withMessage, 6000), 'new-content');
  assert.equal(d.feed(withMessage, 7500), 'stable', 'only once');
});

test('chat area: one short message in an almost empty chat counts, "is typing" does not', () => {
  // Pixel counts measured on a Teams-like chat, 48 by 81 pixels
  const empty = new Uint8Array(48 * 81).fill(245);
  const typing = empty.slice(); typing.fill(200, 3700, 3722);
  const thanks = empty.slice(); thanks.fill(225, 500, 555);
  const d = new ChangeDetector();
  d.feed(empty, 0);
  assert.equal(d.feed(typing, 1000), 'stable');
  assert.equal(d.feed(typing, 2000), 'stable');
  assert.equal(d.feed(thanks, 3000), 'changing');
  assert.equal(d.feed(thanks, 4000), 'new-content');
});

test('bgraToGray converts pixels', () => {
  const g = bgraToGray(new Uint8Array([0, 0, 255, 255, 255, 255, 255, 255]));
  assert.equal(g.length, 2);
  assert.ok(g[0] > 60 && g[0] < 90); // pure red
  assert.ok(g[1] >= 254);
});

import { classifyQuestion } from '../electron/autodetect/questionDetector';

test('question types', () => {
  const cases: [string, string][] = [
    ['Tell me about yourself.', 'About you'],
    ['Why do you want to join this company?', 'About you'],
    ['What are your strengths and weaknesses?', 'About you'],
    ['Tell me about a time you had a conflict with a teammate.', 'Behavioral'],
    ['How do you handle stressful situations?', 'Behavioral'],
    ['What would you do if a release broke production?', 'Situational'],
    ['Write a function to reverse a linked list.', 'Coding'],
    ['What is the time complexity of your solution?', 'Coding'],
    ['How would you design a URL shortener?', 'System design'],
    ['Have you worked with Kubernetes?', 'Experience'],
    ['What is the difference between a process and a thread?', 'Technical'],
    ['So, what are you up to these days?', 'General'],
  ];
  for (const [q, t] of cases) assert.equal(classifyQuestion(q), t, q);
});

import { EchoFilter } from '../electron/autodetect/echoFilter';

test('echo filter: mic hearing the speakers is dropped, real replies are kept', () => {
  let t = 0;
  const f = new EchoFilter(20000, () => t);
  f.noteOtherSide('You need to prepare these five questions really well before any interview round. Number one, tell me about yourself.', true);
  t = 500;
  assert.ok(f.isEcho('you need to prepare these five questions really well before any interview round'));
  assert.ok(f.isEcho('Number one.'));
  f.noteOtherSide('Diksha, what are your salary expectations?', true);
  t = 900;
  assert.ok(f.isEcho('Deeksha, what are your salary expectations?'), 'slightly different spelling still matches');
  assert.equal(f.isEcho('I am currently looking for around ninety thousand based on my experience'), false);
  assert.equal(f.isEcho('Sure, I have five years in Python and FastAPI'), false);
  t = 30000;
  assert.equal(f.isEcho('Number one.'), false, 'old words expire');
});

test('echo filter: catches the other side while it is still being recognised', () => {
  let t = 0;
  const f = new EchoFilter(20000, () => t);
  f.noteOtherSide('how do you handle stressful', false);
  t = 200;
  assert.ok(f.isEcho('how do you handle stressful'));
});

import { PRACTICE_QUESTIONS, stillAnswering } from '../electron/autodetect/practiceQuestions';

test('practice: the next question waits while you talk, but not forever', () => {
    assert.equal(stillAnswering(10_000, 5000, 11_000), true);
    assert.equal(stillAnswering(10_000, 5000, 13_500), false);
    assert.equal(stillAnswering(0, 5000, 5000), false);
    assert.equal(stillAnswering(110_000, 5000, 110_500), false);
});

test('practice script: each question is detected with the type it expects', () => {
  for (const q of PRACTICE_QUESTIONS) {
    assert.ok(isLikelyQuestion(q.text), `should be a question: ${q.text}`);
    if (q.expect !== 'Repeat (skipped)') {
      assert.equal(classifyQuestion(lastSentences(q.text, 2)), q.expect, q.text);
    }
  }
});

test('practice script: the rephrased question is skipped as a repeat', () => {
  const h = harness();
  for (const q of PRACTICE_QUESTIONS) {
    h.say('interviewer', q.text);
    h.advance(1100);
  }
  assert.equal(h.skipped.length, 1);
  assert.match(h.skipped[0].question, /tell me about yourself once more/);
  assert.equal(h.fired.length, PRACTICE_QUESTIONS.length - 1);
});

test('a misheard verb still counts as a question', () => {
    assert.equal(isLikelyQuestion('Hi. Thanks for joining us today. To start, join me about yourself.'), true);
    assert.equal(isLikelyQuestion('Could you introduce yourself.'), true);
    assert.equal(isLikelyQuestion('Thanks for telling us about yourself.'), false);
    assert.equal(isLikelyQuestion('My manager told me about your project.'), false);
});

test('a clear question mark gets a quicker answer; a statement still waits the full pause', () => {
  const h = harness(300);
  h.say('interviewer', 'How did you handle it?');
  h.advance(300);
  assert.equal(h.fired.length, 1, 'quick after a clear question');
  h.say('interviewer', 'Walk me through your last project.');
  h.advance(300);
  assert.equal(h.fired.length, 1, 'no question mark: normal pause');
  h.advance(700);
  assert.equal(h.fired.length, 2);
});

test('noise that never rests is left out; a message next to it still counts', () => {
  // 80 by 40 pixels: a video on the left, the chat on the right
  const frame = (tick: number, message = false) => {
    const p = new Uint8Array(80 * 40).fill(240);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) p[y * 80 + x] = (x * 7 + y * 3 + tick * 90) % 256;
    if (message) for (let y = 10; y < 16; y++) p.fill(60, y * 80 + 50, y * 80 + 70);
    return p;
  };
  const d = new ChangeDetector();
  const seen: string[] = [];
  let t = 0;
  for (; t < 30; t++) seen.push(d.feed(frame(t), t * 1000, 80));
  assert.ok(!seen.includes('new-content'), 'a video alone is no news');
  const after = Array.from({ length: 4 }, () => { t++; return d.feed(frame(t, true), t * 1000, 80); });
  assert.equal(after.filter(s => s === 'new-content').length, 1, after.join());
});

test('a new message counts while moving parts are held back; a video that stops does not', () => {
  // Left half: video. Right half: chat.
  const picture = (video: number, chat: number) => Uint8Array.from({ length: 80 * 40 }, (_, i) => (i % 80 < 40 ? video : chat));
  const d = new ChangeDetector();
  let t = 0;
  for (; t < 10; t++) d.feed(picture(t % 2 ? 200 : 20, 0), t * 1000, 80);
  for (let end = t + 20; t < end; t++) assert.notEqual(d.feed(picture(90, 0), t * 1000, 80, 'restless'), 'new-content');
  const states = Array.from({ length: 4 }, () => d.feed(picture(90, 255), t++ * 1000, 80, 'restless'));
  assert.ok(states.includes('new-content'), String(states));
});

test('a change that is held back counts as soon as nobody holds it', () => {
  const empty = new Uint8Array(400).fill(240);
  const full = empty.slice(); full.fill(20, 100, 200);
  const d = new ChangeDetector();
  d.feed(empty, 0, 20);
  d.feed(full, 1000, 20, 'all');
  assert.equal(d.feed(full, 3000, 20, 'all'), 'changing');
  assert.equal(d.feed(full, 4000, 20), 'new-content');
});

import { meetingApp } from '../electron/autodetect/meetingApps';

test('meeting windows are found by their title', () => {
  for (const [title, name] of [
    ['Weekly sync | Microsoft Teams', 'Microsoft Teams'], ['Chat | Dana Fox | Microsoft Teams', 'Microsoft Teams'],
    ['Microsoft Teams', 'Microsoft Teams'], ['Zoom Meeting', 'Zoom'], ['Zoom Workplace', 'Zoom'], ['Meeting Chat', 'Zoom'],
    ['Meet - abc-defg-hij - Google Chrome', 'Google Meet'], ['Meet – Design review', 'Google Meet'], ['Dana\'s meeting - Webex', 'Webex'],
  ]) assert.equal(meetingApp(title), name, title);
  for (const title of ['', 'Eagle', 'Inbox - Mail', 'main.ts - Visual Studio Code', 'Download Microsoft Teams - Google Chrome', 'zoom in photoshop - Google Search', 'Meeting notes.docx', 'general - Acme - Slack']) assert.equal(meetingApp(title), null, title);
});

import { isRequirement, pointsAtScreen } from '../electron/autodetect/questionDetector';

test('requirements are told from talk about the meeting', () => {
  for (const s of [
    'We need an export button on this page.', 'So the client wants the report every Monday.', 'Okay, please add a filter for the date.',
    'It should also work on a phone.', 'Make sure that we handle empty files.', "I'd like the total at the top.", 'Add a column for the owner.',
    'Yeah so users need to reset their password themselves.', 'The login page must support single sign on.',
  ]) assert.ok(isRequirement(s), s);
  for (const s of [
    'We need to wrap up in five minutes.', 'I need to drop off now.', 'We had a good week.', "Let's move on to the next topic.",
    'I want to thank everybody.', 'We are a team of twelve people.', 'Sounds good to me.',
  ]) assert.equal(isRequirement(s), false, s);
  assert.ok(pointsAtScreen('Why is this button red?') && pointsAtScreen('What are you doing on line 40?'));
  assert.equal(pointsAtScreen('When is the release?'), false);
});

test('a requirement fires like a question, but only where it is wanted', () => {
  const hear = (wanted: boolean) => {
    const fired: AutoTrigger[] = [];
    let run = () => {};
    const c = new AutoAnswerController(t => fired.push(t), () => {}, { answersTasks: () => wanted, setTimer: fn => { run = fn; return 1; }, clearTimer: () => {} });
    c.onTranscript({ speaker: 'interviewer', text: 'Our list gets long. We need a search box here. It should look at the names too.', final: true });
    run();
    return fired;
  };
  assert.deepEqual(hear(true), [{ kind: 'task', question: 'Our list gets long. We need a search box here. It should look at the names too.' }]);
  assert.deepEqual(hear(false), []);
});
