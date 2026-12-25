import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAiError, isModelMissingError } from '../electron/answers/aiErrors';

test('AI errors become one plain sentence', () => {
    assert.match(describeAiError(new Error('No LLM provider available')), /No AI key is set up/);
    assert.match(describeAiError({ status: 401, message: 'Incorrect API key provided' }), /key was refused/);
    assert.match(describeAiError({ status: 429, message: 'You exceeded your current quota (insufficient_quota)' }), /no credit/);
    assert.match(describeAiError({ status: 429, message: 'Rate limit reached' }), /busy or rate-limited/);
    assert.match(describeAiError({ status: 404, message: 'The model `gpt-5.4-chat` does not exist' }), /model isn't available/);
    assert.match(describeAiError(new Error('getaddrinfo ENOTFOUND api.openai.com')), /internet/);
});

test('a missing model is recognised for both providers', () => {
    assert.equal(isModelMissingError({ status: 404, message: 'not found' }), true);
    assert.equal(isModelMissingError({ message: '404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-sonnet-4-6"}}' }), true);
    assert.equal(isModelMissingError({ status: 401, message: 'Incorrect API key' }), false);
});
