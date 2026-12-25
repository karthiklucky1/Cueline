import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'events';
import type { Message, SoundKind } from 'eagle-audio';
import { MeetingSound, type Side } from '../electron/audio/MeetingSound';

function meeting() {
    const listeners: Partial<Record<SoundKind, (m: Message) => void>> = {};
    const devices: Partial<Record<SoundKind, string | undefined>> = {};
    const speech: Record<string, any> = {};
    const texts: string[] = [], problems: string[] = [];
    let made = 0, echoes = 0;
    const sound = new MeetingSound({
        record: (kind, device, listener) => { listeners[kind] = listener; devices[kind] = device; return () => { delete listeners[kind]; }; },
        createSpeech: (side: Side) => {
            made++;
            const calls: any[] = [];
            const s = Object.assign(new EventEmitter(), { calls });
            for (const name of ['start', 'stop', 'write', 'setSampleRate', 'notifySpeechEnded', 'finalize']) (s as any)[name] = (...a: any[]) => calls.push([name, ...a]);
            return (speech[side] = s) as any;
        },
        onText: (side, words) => texts.push(`${side}: ${words.text}`),
        onProblem: (where, e) => problems.push(`${where}: ${e.message}`),
        practice: () => ({ isPracticeRunning: () => false, practiceSystemAudio() { }, practiceOtherSide() { }, practiceMicLine() { }, practiceEchoDropped() { echoes++; } }),
    });
    const say = (side: Side, text: string, isFinal = true) => speech[side].emit('transcript', { text, isFinal, confidence: 1 });
    return { sound, listeners, devices, speech, texts, problems, say, made: () => made, echoes: () => echoes };
}

test('each side goes to its own speech service, with the rate it came in', () => {
    const m = meeting();
    m.sound.start({ user: 'Headset' });
    assert.deepEqual(m.devices, { computer: undefined, microphone: 'Headset' });
    m.listeners.computer!({ sound: Buffer.from([1, 0]), rate: 44100 });
    m.listeners.computer!({ paused: true });
    assert.deepEqual(m.speech.interviewer.calls.map((c: any[]) => c[0]), ['start', 'setSampleRate', 'write', 'notifySpeechEnded']);
    assert.equal(m.sound.otherSideRate, 44100);
    m.listeners.microphone!({ problem: 'unplugged' });
    assert.deepEqual(m.problems, ['Your microphone: unplugged']);
    m.sound.stop();
    assert.ok(!m.sound.on && !m.listeners.computer);
});

test('your line waits for them to finish, and is dropped when it is only their echo', () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
    try {
        const m = meeting();
        m.sound.start();
        m.listeners.computer!({ sound: Buffer.from([9, 9]), rate: 48000 });
        m.say('user', 'what is your experience with kafka');
        mock.timers.tick(800);
        m.say('interviewer', 'What is your experience with Kafka?');
        mock.timers.tick(5000);
        assert.deepEqual(m.texts, ['interviewer: What is your experience with Kafka?']);
        assert.equal(m.echoes(), 1);

        m.say('user', 'I have used it for five years');
        mock.timers.tick(700);
        assert.equal(m.texts[1], 'user: I have used it for five years');
    } finally { mock.timers.reset(); }
});

test('nothing arrives after the meeting stopped', () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
    try {
        const m = meeting();
        m.sound.start();
        m.say('user', 'hello there');
        m.sound.stop();
        mock.timers.tick(10_000);
        assert.deepEqual(m.texts, []);
        assert.doesNotThrow(() => m.speech.user.emit('error', new Error('late')));
    } finally { mock.timers.reset(); }
});

test('changing the speech service keeps the recording', () => {
    const m = meeting();
    m.sound.start();
    const before = m.listeners.computer;
    m.sound.reconnect();
    assert.equal(m.listeners.computer, before);
    assert.equal(m.made(), 4);
    m.listeners.computer!({ sound: Buffer.from([1, 0]), rate: 48000 });
    assert.ok(m.speech.interviewer.calls.some((c: any[]) => c[0] === 'write'));
});
