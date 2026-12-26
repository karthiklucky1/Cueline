import test from 'node:test';
import assert from 'node:assert/strict';
import { fixReadAloud } from '../electron/session/readAloud';

const work = `A lot of my work is IVR and routing. For example, I build API **lookups** that check customer information, so the call gets routed with some context.

This role appeals to me because I want to go further into why callers drop.`;
const conflict = "I go through the SIP logs, share what I'm seeing. If we still disagree, we agree on one test. If we're still stuck, I'd bring in our lead.";
const limiter = "I'd keep the counts in Redis on ElastiCache. I'd use a token bucket, so short bursts are fine. You need things like locks. If I can't pin down a safe fix in about ten minutes, I'd roll back.";
const fix = (line: string) => fixReadAloud(line, [work, conflict, limiter]);

test('a word that only sounds like the answer on screen is put right', () => {
    assert.equal(fix('IVR and routings. For example, I build API hookups'), 'IVR and routings. For example, I build API lookups');
    assert.equal(fix("If we're still stuck, I'd boring in our lead."), "If we're still stuck, I'd bring in our lead.");
    assert.equal(fix('elastic catchy. I\'d use a token bucket, so'), "ElastiCache. I'd use a token bucket, so");
    assert.equal(fix('you need things like logs,'), 'you need things like locks,');
    assert.equal(fix("I can't pin down a Safex in about ten minutes."), "I can't pin down a safe fix in about ten minutes.");
});

test('what the user really says differently stays', () => {
    for (const line of [
        'So mostly I look after the phone system for a bank.',
        'A lot of my work is Python and routing.',             // another word
        'the call got routed with some context',               // another form
        "If I can pin down a safe fix in about ten minutes",   // the opposite
        'pin down a safe fix in about two minutes',            // a number
        'Yes.',
        'I go through the logs, share what I am seeing',
    ]) assert.equal(fix(line), line);
});

test('no answers, or only code, changes nothing', () => {
    assert.equal(fixReadAloud('I build API hookups that check', []), 'I build API hookups that check');
    assert.equal(fixReadAloud('left right equals zero then', ['```python\nleft right equal zero then\n```']), 'left right equals zero then');
});
