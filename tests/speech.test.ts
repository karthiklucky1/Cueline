import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'events';
import { RECOGNITION_LANGUAGES } from '../electron/config/languages';
import { GoogleListener, type GoogleRequest } from '../electron/speech/GoogleListener';
import { LiveListener, type LiveOptions, type LiveService } from '../electron/speech/LiveListener';
import { UploadListener, upload } from '../electron/speech/UploadListener';
import { deepgram, elevenLabs, openAi, soniox } from '../electron/speech/liveServices';
import { azure, groq, openAiUpload, watson } from '../electron/speech/uploadServices';
import { RateChanger, isBlank, loudest, toWav } from '../electron/speech/sound';
import type { Heard, SpeechListener } from '../electron/speech/types';

const english = RECOGNITION_LANGUAGES['english-us'];
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function tone(hz: number, rate: number, secs: number, size = 8000): Buffer {
    const pcm = Buffer.alloc(Math.round(rate * secs) * 2);
    for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(size * Math.sin((2 * Math.PI * hz * i) / rate)), i * 2);
    return pcm;
}

class FakeSocket extends EventEmitter {
    sent: (string | Buffer)[] = [];
    closed = false;
    constructor(readonly url: string, readonly headers: Record<string, string>) { super(); }
    send(data: string | Buffer) { this.sent.push(data); }
    close() { this.closed = true; }
    say(message: object) { this.emit('message', JSON.stringify(message)); }
    get soundBytes() { return this.sent.reduce((sum, s) => sum + (Buffer.isBuffer(s) ? s.length : 0), 0); }
}

function live(service: LiveService, options: LiveOptions = {}) {
    const sockets: FakeSocket[] = [];
    const listener = new LiveListener(service, {
        firstRetryMs: 5,
        ...options,
        connect: (url, headers) => { const s = new FakeSocket(url, headers); sockets.push(s); return s; },
    });
    return { listener, sockets, ...record(listener) };
}

function record(listener: SpeechListener) {
    const heard: Heard[] = [];
    const errors: string[] = [];
    listener.on('transcript', (h: Heard) => heard.push(h));
    listener.on('error', (e: Error) => errors.push(e.message));
    return { heard, errors };
}

const dgResult = (transcript: string, is_final: boolean) => ({ type: 'Results', is_final, channel: { alternatives: [{ transcript, confidence: 0.9 }] } });

// ---- Sound ----

test('changing the rate keeps length and pitch, also across chunk joins', () => {
    for (const [from, to] of [[48000, 16000], [44100, 16000], [16000, 24000], [48000, 24000]]) {
        const input = tone(440, from, 1);
        const whole = new RateChanger(from, to).push(input);
        const pieces = new RateChanger(from, to);
        const parts: Buffer[] = [];
        for (let i = 0; i < input.length; i += 1918) parts.push(pieces.push(input.subarray(i, i + 1918)));
        assert.deepEqual(Buffer.concat(parts), whole, `${from} to ${to}: chunks match one piece`);
        assert.ok(Math.abs(whole.length / 2 - to) < to * 0.01);
        const expected = tone(440, to, 1);
        let worst = 0;
        for (let i = 200; i < whole.length / 2 - 200; i++) worst = Math.max(worst, Math.abs(whole.readInt16LE(i * 2) - expected.readInt16LE(i * 2)));
        assert.ok(worst < 200, `${from} to ${to}: off by ${worst}`);
    }
});

test('tones the lower rate cannot hold are removed', () => {
    assert.ok(loudest(new RateChanger(48000, 16000).push(tone(12000, 48000, 0.5)).subarray(400), 16000) < 100);
});

test('WAV header and silence checks', () => {
    const wav = toWav(Buffer.alloc(3200), 16000);
    assert.equal(wav.length, 3244);
    assert.equal(wav.toString('ascii', 0, 4) + wav.toString('ascii', 8, 16), 'RIFFWAVEfmt ');
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt32LE(40), 3200);
    assert.ok(isBlank(Buffer.alloc(100)));
    assert.ok(!isBlank(Buffer.from([0, 0, 1, 0])));
});

// ---- Live connection ----

test('sound from before the connection is sent once it opens', () => {
    const { listener, sockets } = live(deepgram('k'));
    listener.write(tone(300, 48000, 0.1));
    listener.start();
    listener.write(tone(300, 48000, 0.5));
    listener.write(Buffer.alloc(9600));
    assert.equal(sockets[0].sent.length, 0);
    sockets[0].emit('open');
    assert.ok(Math.abs(sockets[0].soundBytes - 16000) < 200, 'only sound after start, without silence');
    listener.stop();
});

test('a pause asks for final text once, and only after speech', () => {
    const { listener, sockets, heard } = live(deepgram('k'));
    listener.start();
    sockets[0].emit('open');
    listener.notifySpeechEnded();
    listener.write(tone(300, 48000, 0.2));
    listener.notifySpeechEnded();
    listener.notifySpeechEnded();
    listener.finalize();
    assert.equal(sockets[0].sent.filter(s => s === '{"type":"Finalize"}').length, 1);
    sockets[0].say(dgResult('hello there', false));
    sockets[0].say(dgResult('Hello there.', true));
    assert.deepEqual(heard.map(h => [h.text, h.isFinal]), [['hello there', false], ['Hello there.', true]]);
    listener.stop();
});

test('a short breath does not end the sentence', async () => {
    const { listener, sockets } = live(deepgram('k'), { pauseMs: 20 });
    listener.start();
    sockets[0].emit('open');
    const pauses = () => sockets[0].sent.filter(s => typeof s === 'string').length;
    listener.write(tone(300, 48000, 0.1));
    listener.notifySpeechEnded();
    listener.write(tone(300, 48000, 0.1));
    await wait(40);
    assert.equal(pauses(), 0);
    listener.notifySpeechEnded();
    listener.write(Buffer.alloc(1920)); // silence does not cancel it
    await wait(40);
    assert.equal(pauses(), 1);
    listener.stop();
});

test('a dropped connection keeps the text so far, reconnects and replays sound', async () => {
    const { listener, sockets, heard, errors } = live(deepgram('k'));
    listener.start();
    sockets[0].emit('open');
    sockets[0].say(dgResult('what is a', false));
    sockets[0].emit('close');
    assert.deepEqual(heard.at(-1), { text: 'what is a', isFinal: true, confidence: 1 });
    listener.write(tone(300, 48000, 0.2));
    await wait(20);
    assert.equal(sockets.length, 2);
    sockets[1].emit('open');
    assert.ok(sockets[1].soundBytes > 6000);
    assert.deepEqual(errors, []);
    listener.stop();
    await wait(20);
    assert.equal(sockets.length, 2, 'no reconnect after stop');
});

test('the person hears about it once when the service stays unreachable', async () => {
    const { listener, sockets, errors } = live(deepgram('k'), { firstRetryMs: 1 });
    listener.start();
    for (let i = 0; i < 4; i++) { sockets.at(-1)!.emit('error', new Error('ENOTFOUND')); await wait(20); }
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Can't reach Deepgram/);
    listener.stop();
});

test('a refused key stops at once with a clear message', async () => {
    const { listener, sockets, errors } = live(deepgram('bad'));
    listener.start();
    sockets[0].emit('unexpected-response', {}, { statusCode: 401 });
    await wait(20);
    assert.equal(sockets.length, 1);
    assert.match(errors[0], /refused the API key/);
    listener.stop();
});

test('refused special terms are dropped and the connection is tried again', () => {
    const { listener, sockets, errors } = live(deepgram('k'), { terms: () => ['Kubernetes', 'C++'] });
    listener.start();
    assert.match(sockets[0].url, /keyterm=Kubernetes&keyterm=C%2B%2B/);
    sockets[0].emit('unexpected-response', {}, { statusCode: 400 });
    assert.doesNotMatch(sockets[1].url, /keyterm/);
    assert.deepEqual(errors, []);
    listener.stop();
});

test('a new language reconnects, and terms are for English only', () => {
    const { listener, sockets } = live(deepgram('k'), { terms: () => ['Redis'] });
    listener.start();
    sockets[0].emit('open');
    listener.setRecognitionLanguage('german');
    assert.equal(sockets[0].sent.at(-1), '{"type":"CloseStream"}');
    assert.ok(sockets[0].closed);
    assert.match(sockets[1].url, /language=de/);
    assert.doesNotMatch(sockets[1].url, /Redis/);
    listener.stop();
});

test('OpenAI goes over to uploads when its live service refuses us', async () => {
    const uploaded: number[] = [];
    const fetcher = (async (_: any, init: any) => {
        uploaded.push((init.body.get('file') as Blob).size);
        return new Response(JSON.stringify({ text: 'From the upload.' }));
    }) as typeof fetch;
    const { listener, sockets, heard, errors } = live(openAi('k'), { backup: () => new UploadListener(openAiUpload('k'), { fetcher }) });
    listener.start();
    listener.write(tone(300, 48000, 1));
    sockets[0].emit('unexpected-response', {}, { statusCode: 404 });
    listener.write(tone(300, 48000, 1));
    listener.notifySpeechEnded();
    await wait(20);
    assert.deepEqual(errors, []);
    assert.equal(heard[0].text, 'From the upload.');
    assert.ok(Math.abs(uploaded[0] - 64044) < 1500, `both seconds are in: ${uploaded[0]}`);
    listener.stop();
});

// ---- Each live service ----

test('Soniox: whole sentences are final, the rest is live', () => {
    const call = soniox('k').call({ language: english, terms: ['Kafka'] });
    const hello = JSON.parse(call.hello!);
    assert.equal(hello.api_key, undefined);
    assert.equal(call.headers.Authorization, 'Bearer k');
    assert.deepEqual(hello.context, { terms: ['Kafka'] });
    const token = (text: string, is_final: boolean) => ({ text, is_final });
    assert.deepEqual(call.read({ tokens: [token('How ', true), token('are', false)] }).map((n: any) => [n.text, n.isFinal]), [['How are', false]]);
    assert.deepEqual(call.read({ tokens: [token('are you?', true), token('<end>', true), token(' I', false)] }).map((n: any) => [n.text, n.isFinal]),
        [['How are you?', true], [' I', false]]);
    assert.deepEqual(call.read({ tokens: [token('<fin>', true)] }), []);
    assert.equal((call.read({ error_code: 401, error_message: 'bad key' })[0] as any).type, 'stop');
});

test('ElevenLabs: chunks of at least 100 ms, a pause commits', () => {
    const { listener, sockets, heard, errors } = live(elevenLabs('k'));
    listener.start();
    sockets[0].emit('open');
    for (let i = 0; i < 13; i++) listener.write(tone(300, 48000, 0.02));
    listener.notifySpeechEnded();
    const sent = sockets[0].sent.map(s => JSON.parse(String(s)));
    assert.ok(sent.slice(0, 2).every(m => Buffer.from(m.audio_base_64, 'base64').length >= 3200 && !m.commit));
    assert.deepEqual(sent.map(m => m.commit), [false, false, false, true]);
    sockets[0].say({ message_type: 'partial_transcript', text: 'tell me' });
    sockets[0].say({ message_type: 'committed_transcript', text: 'Tell me.' });
    sockets[0].say({ message_type: 'commit_throttled', error: 'too soon' });
    assert.deepEqual(heard.map(h => [h.text, h.isFinal]), [['tell me', false], ['Tell me.', true]]);
    sockets[0].say({ message_type: 'quota_exceeded', error: 'no credit left' });
    assert.deepEqual(errors, ['ElevenLabs: no credit left']);
    listener.stop();
});

test('OpenAI: parts are joined per sentence', () => {
    const call = openAi('k').call({ language: english, terms: ['<b>Go'] });
    const input = JSON.parse(call.hello!).session.audio.input;
    assert.deepEqual(input.transcription, { model: 'gpt-live-transcribe', languages: ['en'], keywords: ['b Go'] });
    const kind = 'conversation.item.input_audio_transcription.';
    call.read({ type: kind + 'delta', item_id: 'a', delta: 'What ' });
    call.read({ type: kind + 'delta', item_id: 'b', delta: 'Next' });
    assert.deepEqual(call.read({ type: kind + 'delta', item_id: 'a', delta: 'is' }).map((n: any) => n.text), ['What is']);
    assert.deepEqual(call.read({ type: kind + 'completed', item_id: 'a', transcript: 'What is Go?' }).map((n: any) => [n.text, n.isFinal]), [['What is Go?', true]]);
    assert.deepEqual(call.read({ type: 'error', error: { code: 'input_audio_buffer_commit_empty' } }), []);
    assert.equal((call.read({ type: 'error', error: { code: 'invalid_api_key', message: 'x' } })[0] as any).type, 'stop');
});

// ---- Uploads ----

test('sentences are uploaded in order, silence is not', async () => {
    let count = 0;
    const fetcher = (async () => {
        const n = ++count;
        await wait(n === 1 ? 20 : 1);
        return new Response(JSON.stringify({ text: `Sentence ${n}.` }));
    }) as typeof fetch;
    const listener = new UploadListener(groq('k'), { fetcher });
    const { heard } = record(listener);
    listener.start();
    listener.write(Buffer.alloc(96000));
    listener.notifySpeechEnded();
    for (let i = 0; i < 2; i++) { listener.write(tone(300, 48000, 1)); listener.notifySpeechEnded(); }
    listener.write(Buffer.alloc(1920)); // the gap between sentences
    listener.write(tone(300, 48000, 1, 20)); // almost silent
    listener.notifySpeechEnded();
    await wait(60);
    assert.deepEqual(heard.map(h => h.text), ['Sentence 1.', 'Sentence 2.']);
});

test('long talk without a pause is uploaded in parts', async () => {
    let count = 0;
    const fetcher = (async () => { count++; return new Response('{"text":"x"}'); }) as typeof fetch;
    const listener = new UploadListener(groq('k'), { fetcher });
    listener.start();
    for (let i = 0; i < 32; i++) listener.write(tone(300, 48000, 1));
    await wait(20);
    assert.equal(count, 2);
});

test('upload errors carry the reason; Watson parts are joined', async () => {
    const refuse = (async () => new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 })) as typeof fetch;
    await assert.rejects(upload(groq('k'), tone(300, 16000, 1), english, [], refuse), /Groq answered with 401: Invalid API Key/);
    assert.equal(watson('k').read({ results: [{ alternatives: [{ transcript: 'one ' }] }, { alternatives: [{ transcript: 'two' }] }] }), 'one  two');
    assert.match(watson('k').request(Buffer.alloc(0), RECOGNITION_LANGUAGES['spanish'], []).url, /model=es-ES_Telephony/);
    assert.throws(() => watson('k').request(Buffer.alloc(0), RECOGNITION_LANGUAGES['russian'], []), /can't transcribe Russian/);
    assert.match(azure('k', 'westeurope').request(Buffer.alloc(0), RECOGNITION_LANGUAGES['french'], []).url, /^https:\/\/westeurope\..*language=fr-FR$/);
});

// ---- Google ----

class FakeGoogle extends EventEmitter implements GoogleRequest {
    bytes = 0; ended = false;
    write(pcm: Buffer) { this.bytes += pcm.length; }
    end() { this.ended = true; }
    destroy() { /* nothing */ }
}

test('Google: one request per stretch of talking, late results still count', () => {
    const requests: FakeGoogle[] = [];
    let now = 0;
    const listener = new GoogleListener({ now: () => now, connect: () => { const r = new FakeGoogle(); requests.push(r); return r; } });
    const { heard, errors } = record(listener);
    listener.start();
    listener.write(Buffer.alloc(9600));
    assert.equal(requests.length, 0, 'silence opens nothing');
    listener.write(tone(300, 48000, 0.5));
    listener.notifySpeechEnded();
    assert.ok(requests[0].ended);
    listener.write(tone(300, 48000, 0.5));
    assert.equal(requests.length, 2);
    requests[0].emit('data', { results: [{ isFinal: true, alternatives: [{ transcript: 'First.' }] }] });
    requests[1].emit('data', { results: [{ isFinal: false, alternatives: [{ transcript: 'sec' }] }] });
    now = 5 * 60_000;
    listener.write(tone(300, 48000, 0.5));
    assert.equal(requests.length, 3, 'a new request before the 5 minute limit');
    requests[1].emit('error', Object.assign(new Error('too long'), { code: 11 }));
    assert.deepEqual(heard.map(h => [h.text, h.isFinal]), [['First.', true], ['sec', false], ['sec', true]]);
    assert.deepEqual(errors, []);
    requests[2].emit('error', new Error('Could not load the default credentials'));
    assert.match(errors[0], /service account file/);
    listener.stop();
});
