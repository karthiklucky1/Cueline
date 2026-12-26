import test from 'node:test';
import assert from 'node:assert/strict';
import { AI, type AiParts, type AiSettings } from '../electron/ai/AI';
import { askChatGpt, askClaude, askGemini, askGroq, askOpenAi } from '../electron/ai/cloud';
import { listModels, standIn } from '../electron/ai/modelList';
import { CLOUD, CLOUD_SERVICES, currentModel, serviceOf, type CloudService } from '../electron/ai/models';
import { askOllama, lines } from '../electron/ai/ollama';
import { askOwnService, atPath, fillIn, findAnswer } from '../electron/ai/ownService';
import type { AiRequest } from '../electron/ai/request';
import { isModelMissingError } from '../electron/answers/aiErrors';

const PICTURE = { type: 'image/jpeg', base64: 'AAAA' };
const REQUEST: AiRequest = { model: 'm', system: 'Be short.', message: 'Hi', pictures: [] };
async function* pieces<T>(...items: T[]) { yield* items; }
async function all(words: AsyncIterable<string>) { let text = ''; for await (const w of words) text += w; return text; }
const collect = async (items: AsyncIterable<string>) => { const list: string[] = []; for await (const i of items) list.push(i); return list; };
const jsonReply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Behaviour = (request: AiRequest) => AsyncGenerator<string, void, unknown>;
const says = (text: string): Behaviour => async function* () { yield text; };
const fails = (error: object | string): Behaviour => async function* () { throw typeof error === 'string' ? new Error(error) : error; };

function setUp(services: Partial<Record<CloudService, Behaviour>>, settings: Partial<AiSettings> = {}, parts: Partial<AiParts> = {}) {
    const asked: [string, AiRequest][] = [];
    const ai = new AI(
        { key: s => services[s] && `${s}-key`, ownServices: () => [], language: () => 'Telugu', groqFirst: () => false, ...settings },
        {
            connect: service => ({ raw: service, ask: r => { asked.push([service, r]); return services[service]!(r); } }),
            listModels: async () => [],
            readPicture: async () => PICTURE,
            askOllama: r => { asked.push(['ollama', r]); return says('local')(r); },
            askOwnService: async (own, r) => { asked.push([own.name, r]); return 'own'; },
            ...parts,
        });
    return { ai, asked, services: () => asked.map(a => a[0]) };
}

test('every model Eagle offers belongs to its own service, and old choices still lead somewhere', () => {
    for (const service of CLOUD_SERVICES) for (const [id] of CLOUD[service].models) {
        assert.equal(serviceOf(id), service, id);
        assert.equal(currentModel(id), id);
    }
    for (const old of ['gemini-3.1-flash-lite-preview', 'gpt-5.3-chat-latest', 'claude-sonnet-4-6', 'llama-3.3-70b-versatile', 'gpt-4o', 'claude', 'llama', 'gemini', 'gemini-pro']) {
        const now = currentModel(old);
        assert.ok(CLOUD_SERVICES.some(s => CLOUD[s].models.some(m => m[0] === now)), old);
    }
    assert.equal(serviceOf('ollama-llama3'), null);
    assert.equal(serviceOf('o4-mini'), 'openai');
});

test('the picked model answers, in the chosen language, with small pictures and the context', async () => {
    const { ai, asked } = setUp({ openai: says('no'), claude: says('yes') });
    ai.model = 'claude-haiku-5-5';
    assert.equal(await all(ai.streamChat('Why?', ['/a.png'], 'They said X', 'Rules')), 'yes');
    const [service, request] = asked[0];
    assert.equal(service, 'claude');
    assert.equal(request.model, 'claude-haiku-5-5');
    assert.match(request.system, /^Rules\n\nWrite in Telugu/);
    assert.match(request.message, /^They said X\n\nQUESTION:\nWhy\?$/);
    assert.deepEqual(request.pictures, [PICTURE]);
});

test('another service helps when the picked one has no key or fails before answering', async () => {
    const noKey = setUp({ groq: says('groq') });
    noKey.ai.model = 'claude-sonnet-5-6';
    assert.equal(await all(noKey.ai.streamChat('?')), 'groq');

    const down = setUp({ claude: fails('overloaded'), openai: fails('also down'), gemini: says('gemini') });
    down.ai.model = 'claude-sonnet-5-6';
    assert.equal(await all(down.ai.streamChat('?')), 'gemini');
    assert.deepEqual(down.services(), ['claude', 'openai', 'gemini']);

    const none = setUp({ claude: fails('overloaded'), openai: fails('also down') });
    none.ai.model = 'claude-sonnet-5-6';
    await assert.rejects(all(none.ai.streamChat('?')), /overloaded/, 'the picked service explains what is wrong');
    await assert.rejects(all(setUp({}).ai.streamChat('?')), /No AI provider/);
});

test('half an answer is never followed by one from somewhere else', async () => {
    const { ai, services } = setUp({ claude: async function* () { yield 'Half'; throw new Error('cut off'); }, openai: says('other') });
    ai.model = 'claude-sonnet-5-6';
    await assert.rejects(all(ai.streamChat('?')), /cut off/);
    assert.deepEqual(services(), ['claude']);
});

test('fast answers come from Groq, but not for pictures', async () => {
    const { ai, asked } = setUp({ groq: says('g'), claude: says('c') }, { groqFirst: () => true });
    ai.model = 'claude-sonnet-5-6';
    assert.equal(await all(ai.streamChat('?')), 'g');
    assert.equal(asked[0][1].model, CLOUD.groq.models[0][0]);
    assert.equal(await all(ai.streamChat('?', ['/a.png'])), 'c');
});

test('a model on this computer or a service of your own never falls back to the cloud', async () => {
    const { ai, asked } = setUp({ openai: says('cloud') }, { ownServices: () => [{ id: 'mine', name: 'Work', curlCommand: '' }] },
        { askOwnService: async () => { throw new Error('refused'); } });
    ai.model = 'ollama-llama3:8b';
    assert.equal(await all(ai.streamChat('?')), 'local');
    assert.equal(asked[0][1].model, 'llama3:8b');
    ai.model = 'mine';
    await assert.rejects(all(ai.streamChat('?')), /refused/);
    assert.equal(asked.length, 1);
});

test('a model the account does not have is replaced once and remembered', async () => {
    let lists = 0;
    const { ai, asked } = setUp({ gemini: r => (r.model === 'gemini-9-flash' ? says('ok') : fails({ status: 404, message: 'not found' }))(r) }, {},
        { listModels: async () => { lists++; return ['gemini-9-pro', 'gemini-9-flash'].map(id => ({ id, label: id })); } });
    ai.model = 'gemini-3.8-flash';
    assert.equal(await all(ai.streamChat('?')), 'ok');
    assert.equal(await all(ai.streamChat('?')), 'ok');
    assert.equal(lists, 1);
    assert.deepEqual(asked.map(a => a[1].model), ['gemini-3.8-flash', 'gemini-9-flash', 'gemini-9-flash']);
});

test('writing keeps the instructions as they are; testing a key really asks', async () => {
    const { ai, asked } = setUp({ openai: says('Title') });
    assert.equal(await ai.write('Name it', 'talk'), 'Title');
    assert.equal(asked[0][1].system, 'Name it');
    await ai.test('openai', 'new-key');
    const bad = setUp({ openai: fails({ status: 401, message: 'Incorrect API key' }) });
    await assert.rejects(bad.ai.test('openai', 'x'), (e: any) => e.status === 401);
});

test('web research starts with the picked service', () => {
    const { ai } = setUp({ openai: says(''), gemini: says(''), groq: says('') });
    ai.model = 'gemini-3.8-flash';
    const list = ai.researchProviders();
    assert.deepEqual(list.map(p => p.name), ['gemini', 'openai']);
    assert.equal(list[0].models[0], 'gemini-3.8-flash');
});

test('each service gets the request in its own form', async () => {
    let sent: any;
    const withPicture = { ...REQUEST, pictures: [PICTURE] };
    const openai = { chat: { completions: { create: async (r: any) => { sent = r; return pieces({ choices: [{ delta: { content: 'a' } }] }, { choices: [] }, { choices: [{ delta: { content: 'b' } }] }); } } } };
    assert.equal(await all(askOpenAi(openai, withPicture)), 'ab');
    assert.equal(sent.messages[0].role, 'system');
    assert.equal(sent.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,AAAA');

    await all(askGroq(openai, { ...REQUEST, model: 'openai/gpt-oss-120b' }));
    assert.equal(sent.reasoning_effort, 'low');
    await all(askGroq(openai, { ...REQUEST, model: 'openai/gpt-oss-120b', pictures: [PICTURE, PICTURE, PICTURE, PICTURE] }));
    assert.equal(sent.model, 'qwen/qwen3.8-27b');
    assert.equal(sent.messages[1].content.length, 4, 'the question and at most three pictures');

    const claude = { messages: { create: async (r: any) => { sent = r; return pieces({ type: 'message_start' }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hm' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'c' } }); } } };
    assert.equal(await all(askClaude(claude, { ...withPicture, model: 'claude-sonnet-5-6', system: 'x'.repeat(4000) })), 'c');
    assert.equal(sent.system[0].cache_control.type, 'ephemeral');
    assert.equal(sent.output_config.effort, 'low');
    assert.equal('temperature' in sent, false, 'newer Claude models refuse it');
    assert.equal(sent.messages[0].content[0].source.media_type, 'image/jpeg');

    const gemini = { models: { generateContentStream: async (r: any) => { sent = r; return pieces({ text: 'g' }, { text: undefined }); } } };
    assert.equal(await all(askGemini(gemini, withPicture)), 'g');
    assert.equal(sent.config.systemInstruction, 'Be short.');
    assert.equal(sent.contents[0].parts[1].inlineData.data, 'AAAA');
});

test('models that think first are told to think briefly', async () => {
    const sent: any[] = [];
    let refuse = false;
    const openai = { chat: { completions: { create: async (r: any) => {
        sent.push(r);
        if (refuse && r.reasoning_effort) throw Object.assign(new Error("Unsupported value: 'low'"), { status: 400, param: 'reasoning_effort' });
        return pieces({ choices: [{ delta: { content: 'a' } }] });
    } } } };
    for (const model of ['gpt-6.3-astra', 'gpt-5.5', 'o3', 'chat-latest', 'gpt-4.1', 'gpt-5-pro']) await all(askChatGpt(openai, { ...REQUEST, model }));
    assert.deepEqual(sent.map(r => r.reasoning_effort), ['low', 'low', 'low', undefined, undefined, undefined]);
    refuse = true;
    assert.equal(await all(askChatGpt(openai, { ...REQUEST, model: 'gpt-7' })), 'a', 'asks again without the level');

    const levels: any[] = [];
    const gemini = { models: { generateContentStream: async (r: any) => { levels.push(r.config.thinkingConfig?.thinkingLevel); return pieces({ text: 'g' }); } } };
    for (const model of ['gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-3.5-flash-lite', 'gemini-2.5-flash']) await all(askGemini(gemini, { ...REQUEST, model }));
    assert.deepEqual(levels, ['LOW', 'LOW', undefined, undefined]);
});

test('model lists keep chat models only', async () => {
    const get = (body: unknown, status = 200) => async () => jsonReply(body, status) as any;
    const ids = async (service: CloudService, body: unknown) => (await listModels(service, 'k', get(body))).map(m => m.id);
    assert.deepEqual(await ids('openai', { data: ['gpt-6-luna', 'gpt-6-realtime', 'whisper-1', 'chat-latest', 'text-embedding-3', 'sora-2'].map(id => ({ id })) }), ['chat-latest', 'gpt-6-luna']);
    assert.deepEqual(await ids('groq', { data: ['whisper-large-v3', 'openai/gpt-oss-120b', 'meta-llama/llama-prompt-guard-2-22m', 'canopylabs/orpheus-v1-english'].map(id => ({ id })) }), ['openai/gpt-oss-120b']);
    assert.deepEqual(await ids('gemini', { models: [
        { name: 'models/gemini-3.8-flash', displayName: 'Flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }] }), ['gemini-3.8-flash']);
    await assert.rejects(listModels('claude', 'k', get({ error: { message: 'invalid x-api-key' } }, 401)), (e: any) => e.status === 401 && /x-api-key/.test(e.message));
    assert.equal(standIn('claude', ['claude-opus-6', 'claude-sonnet-5-5', 'claude-sonnet-6'], 'claude-sonnet-5-6'), 'claude-sonnet-6');
    assert.equal(standIn('openai', [], 'x'), null);
});

test('Ollama: lines cut in the middle, pictures and errors', async () => {
    const encoder = new TextEncoder(), bytes = encoder.encode('{"message":{"content":"నమ"}}\n{"message":{"content":"స్తే"}}\n{"done":true}');
    async function* cut() { for (let i = 0; i < bytes.length; i += 5) yield bytes.slice(i, i + 5); }
    assert.equal((await collect(lines(cut()))).length, 3);
    let body: any;
    const send = (reply: Response) => (async (_: any, options: any) => { body = JSON.parse(options.body); return reply; }) as typeof fetch;
    assert.equal(await all(askOllama({ ...REQUEST, pictures: [PICTURE] }, send(new Response(bytes)))), 'నమస్తే');
    assert.deepEqual(body.messages[1].images, ['AAAA']);
    assert.equal(body.options.num_ctx, 16_384, 'more than the 4096 Ollama takes by itself');
    await all(askOllama({ ...REQUEST, system: 'x'.repeat(50_000) }, send(new Response(bytes))));
    assert.equal(body.options.num_ctx, 32_768);
    await assert.rejects(all(askOllama(REQUEST, send(jsonReply({ error: 'model "m" not found' }, 404)))), (e: any) => isModelMissingError(e));
    await assert.rejects(all(askOllama(REQUEST, (async () => { throw new TypeError('fetch failed'); }) as typeof fetch)), /not running/);
});

test('a service of your own: places are filled in and the answer is found', async () => {
    assert.deepEqual(fillIn({ a: ['{{TEXT}}', 3], b: '{{OTHER}}' }, { TEXT: 'costs $& "5"' }), { a: ['costs $& "5"', 3], b: '{{OTHER}}' });
    assert.equal(atPath({ a: [{ b: 'x' }] }, 'a[0].b'), 'x');
    assert.equal(findAnswer({ choices: [{ message: { content: 'hello' } }] }), 'hello');
    assert.throws(() => findAnswer({ odd: 1 }), /not found in the reply/);
    assert.throws(() => findAnswer({ odd: 1 }, 'a.b'), /"a\.b"/);

    const sent: any[] = [];
    const send = (reply: Response) => (async (address: any, options: any) => { sent.push([address, options]); return reply; }) as typeof fetch;
    const own = { name: 'Work', curlCommand: `curl https://ai.example.com/chat -H "Content-Type: application/json" -d '{"q": "{{TEXT}}"}'` };
    assert.equal(await askOwnService(own, { ...REQUEST, message: 'He said "hi"\nok' }, send(jsonReply({ response: 'fine' }))), 'fine');
    assert.equal(sent[0][0], 'https://ai.example.com/chat');
    assert.equal(JSON.parse(sent[0][1].body).q, 'Be short.\n\nHe said "hi"\nok');
    for (const [data, message] of [['{"q": "{{USER_MESSAGE}}"}', 'Be short.\n\nHi'], ['{"s": "{{SYSTEM_PROMPT}}", "q": "{{USER_MESSAGE}}"}', 'Hi']]) {
        await askOwnService({ name: 'Work', curlCommand: `curl https://ai.example.com/chat -d '${data}'` }, REQUEST, send(jsonReply({ response: 'fine' })));
        assert.equal(JSON.parse(sent[sent.length - 1][1].body).q, message, 'the instructions are never left out');
    }
    await assert.rejects(askOwnService(own, REQUEST, send(jsonReply({ error: { message: 'no access' } }, 403))), (e: any) => e.status === 403 && /Work: no access/.test(e.message));
});
