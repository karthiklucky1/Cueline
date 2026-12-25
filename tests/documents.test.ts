import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassageIndex, formatPassages, splitIntoPassages, tokenize } from '../electron/documents/search';

const filler = (topic: string) => `${topic} `.repeat(110).trim();
const HANDBOOK = {
  id: 'h', name: 'Handbook.pdf',
  text: [
    filler('Office parking spaces open at eight.'),
    'Refund policy\n\nCustomers get a full refund within 45 days. After that, store credit only.',
    filler('Laptops are replaced every three years.'),
  ].join('\n\n'),
};

test('finds the passage that answers the question', () => {
  const found = new PassageIndex([HANDBOOK]).search('How long do customers have to get refunds?', 2000);
  assert.equal(found.length, 1);
  assert.match(found[0].text, /45 days/);
});

test('nothing fits: no passages and no prompt text', () => {
  const found = new PassageIndex([HANDBOOK]).search('kubernetes autoscaling', 2000);
  assert.deepEqual(found, []);
  assert.equal(formatPassages(found), '');
  assert.deepEqual(new PassageIndex([]).search('anything', 2000), []);
});

test('stays within the size limit', () => {
  const found = new PassageIndex([HANDBOOK]).search('parking laptops refund', 1500);
  assert.ok(found.reduce((n, p) => n + p.text.length, 0) <= 1500);
});

test('splitting loses no words, and passages stay small', () => {
  const passages = splitIntoPassages(HANDBOOK);
  assert.ok(passages.every(p => p.text.length <= 900));
  assert.deepEqual(passages.map(p => p.text).join(' ').split(/\s+/), HANDBOOK.text.split(/\s+/));
  const unbroken = splitIntoPassages({ id: 'u', name: 'u', text: 'x'.repeat(2500) });
  assert.equal(unbroken.map(p => p.text).join('').length, 2500);
});

test('words: other scripts work and simple endings match', () => {
  assert.deepEqual(tokenize('ధర ఎంత?'), ['ధర', 'ఎంత']);
  for (const [a, b] of [['refunds', 'refund'], ['policies', 'policy'], ['pricing', 'price'], ['hired', 'hiring'], ['costs', 'cost'], ['plans', 'plan']]) {
    assert.deepEqual(tokenize(a), tokenize(b), `${a} / ${b}`);
  }
});

test('the prompt names each document once', () => {
  const text = formatPassages([
    { docId: 'a', docName: 'A.pdf', index: 0, text: 'one' },
    { docId: 'a', docName: 'A.pdf', index: 1, text: 'two' },
    { docId: 'b', docName: 'B.pdf', index: 0, text: 'three' },
  ]);
  assert.equal(text.match(/\[Document: A\.pdf\]/g)?.length, 1);
  assert.ok(text.indexOf('two') < text.indexOf('B.pdf'));
});
