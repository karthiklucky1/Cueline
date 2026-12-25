import { test } from 'node:test';
import assert from 'node:assert/strict';
import { researchTopic } from '../electron/prep/webResearch';

const refuse = (status: number) => async () => { throw Object.assign(new Error(`status ${status}`), { status }); };

test('Claude: continues a paused search and keeps only the notes after it', async () => {
  const requests: any[] = [];
  const replies = [
    { stop_reason: 'pause_turn', content: [{ type: 'text', text: "I'll look this up." }, { type: 'server_tool_use' }] },
    {
      stop_reason: 'end_turn', content: [
        { type: 'web_search_tool_result', content: [] },
        { type: 'text', text: 'Acme makes ' },
        { type: 'text', text: 'rockets.', citations: [{ url: 'https://acme.example/a', title: 'Acme' }, { url: 'https://acme.example/a', title: 'Acme' }] },
      ],
    },
  ];
  const client = { messages: { create: async (r: any) => { requests.push(structuredClone(r)); return replies[requests.length - 1]; } } };
  const r = await researchTopic([{ name: 'claude', client, models: ['m'] }], 'p');
  assert.equal(r.text, 'Acme makes rockets.');
  assert.deepEqual(r.sources, [{ title: 'Acme', url: 'https://acme.example/a' }]);
  assert.deepEqual(requests[1].messages[1], { role: 'assistant', content: replies[0].content });
});

test('OpenAI: reads the notes and cited pages, and tries the next model when one is refused', async () => {
  const tried: string[] = [];
  const client = {
    responses: {
      create: async (r: any) => {
        tried.push(r.model);
        if (r.model === 'old') return refuse(404)();
        return { output_text: 'Notes', output: [{ type: 'web_search_call' }, { type: 'message', content: [{ annotations: [{ type: 'url_citation', url: 'https://x.example', title: 'X' }] }] }] };
      },
    },
  };
  const r = await researchTopic([{ name: 'openai', client, models: ['old', 'new'] }], 'p');
  assert.deepEqual(tried, ['old', 'new']);
  assert.deepEqual(r.sources, [{ title: 'X', url: 'https://x.example' }]);
});

test('Gemini takes over when the first provider fails; unsafe links are dropped', async () => {
  let claudeCalls = 0;
  const claude = { messages: { create: async () => { claudeCalls++; return refuse(401)(); } } };
  const gemini = {
    models: {
      generateContent: async () => ({
        text: 'Notes',
        candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://g.example', title: 'G' } }, { web: { uri: 'javascript:alert(1)' } }], searchEntryPoint: { renderedContent: '<b>s</b>' } } }],
      }),
    },
  };
  const r = await researchTopic([{ name: 'claude', client: claude, models: ['a', 'b'] }, { name: 'gemini', client: gemini, models: ['g'] }], 'p');
  assert.equal(claudeCalls, 1, 'a refused key is not tried again with another model');
  assert.deepEqual(r.sources, [{ title: 'G', url: 'https://g.example' }]);
  assert.equal(r.suggestionsHtml, '<b>s</b>');
});

test('no provider that can search, or an empty reply, is an error', async () => {
  await assert.rejects(researchTopic([], 'p'), /API key/);
  await assert.rejects(researchTopic([{ name: 'openai', client: { responses: { create: async () => ({ output_text: '' }) } }, models: ['m'] }], 'p'), /no notes/);
});
