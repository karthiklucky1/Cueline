import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeRecorder } from '../electron/autodetect/practiceReport';

function clock() {
    let t = 1000;
    return { now: () => t, add: (ms: number) => { t += ms; } };
}

/** Feed `seconds` of 20 ms chunks; `rate` = samples per second that really arrive. */
function feed(rec: PracticeRecorder, c: ReturnType<typeof clock>, seconds: number, rate: number, pauseAt = -1) {
    const per = Math.round(rate / 50);
    for (let i = 0; i < seconds * 50; i++) {
        c.add(20);
        const quiet = pauseAt >= 0 && i >= pauseAt && i < pauseAt + 20;
        rec.systemAudio(per, !quiet);
    }
}

test('practice report: normal speed, heard, answered, echo removed', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(1, 'To start, tell me about yourself.', 'About you');
    feed(rec, c, 3, 48000, 60);           // 3 s of speech with a 0.4 s pause in it
    rec.otherSide('To start, tell me', false);
    rec.echoDropped();
    rec.otherSide('To start, tell me about yourself.', true);
    rec.speechEnded();
    c.add(900);
    rec.answered('About you');
    const s = rec.summary(48000);
    assert.equal(s.speed, 'normal');
    assert.deepEqual([s.total, s.heard, s.rightType, s.answered, s.echoLeaks], [1, 1, 1, 1, 0]);
    const r = rec.report({ systemRate: 48000, sttRate: 48000, finishedAll: true });
    assert.match(r, /1\. OK/);
    assert.match(r, /1 echo line\(s\) removed/);
});

test('practice report: audio arriving at half the rate is flagged as double speed', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(1, 'Tell me about a time you had a conflict.', 'Behavioral');
    feed(rec, c, 4, 24000);
    rec.speechEnded();
    assert.equal(rec.summary(48000).speed, 'double');
    assert.match(rec.report({ systemRate: 48000, sttRate: 48000, finishedAll: false }), /DOUBLE SPEED/);
});

test('practice report: nothing heard and a mic leak are failures', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(2, 'How did you handle it?', 'Behavioral');
    rec.micLine('How did you handle it?');
    rec.speechEnded();
    const s = rec.summary(48000);
    assert.deepEqual([s.heard, s.rightType, s.echoLeaks], [0, 0, 1]);
    const r = rec.report({ systemRate: 48000, sttRate: 48000, finishedAll: true });
    assert.match(r, /FAIL/);
    assert.match(r, /NOTHING on the other-side channel/);
    assert.match(r, /NO ANSWER/);
});

test('practice report: the repeat question passes only when skipped', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(8, 'Sorry, could you tell me about yourself once more?', 'Repeat (skipped)');
    rec.otherSide('Sorry, could you tell me about yourself once more?', true);
    rec.skipped();
    assert.equal(rec.summary(48000).rightType, 1);
});

test('practice report: a failed AI call is not counted as answered', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(1, 'To start, tell me about yourself.', 'About you');
    rec.otherSide('To start, tell me about yourself.', true);
    rec.answered('About you');
    rec.aiError('No AI key is set up.');
    rec.answerResult(false);
    const s = rec.summary(48000);
    assert.deepEqual([s.answered, s.rightType], [0, 0]);
    assert.match(rec.report({ systemRate: 48000, sttRate: 48000, finishedAll: true }), /AI FAILED after .*No AI key is set up/);
});

test('practice report: you reading the answer aloud is not counted as echo', () => {
    const c = clock();
    const rec = new PracticeRecorder(c.now);
    rec.startQuestion(3, 'What is the difference between a process and a thread?', 'Technical');
    rec.micLine('What is the difference between a process and a thread?');   // the practice voice
    rec.micLine('A process is a running program with its own memory.');      // you
    rec.micLine('Okay.');                                                     // you
    const s = rec.summary(48000);
    assert.equal(s.echoLeaks, 1);
    assert.match(rec.report({ systemRate: 48000, sttRate: 48000, finishedAll: true }), /2 line\(s\) of you talking/);
});
