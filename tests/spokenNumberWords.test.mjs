import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSpokenNumberWords } from '../src/core/formEngine.js';

test('normalizes digit words separated by speech-recognition punctuation', () => {
  assert.equal(normalizeSpokenNumberWords('Two, eight.'), '28');
  assert.equal(normalizeSpokenNumberWords('இரண்டு, எட்டு.'), '28');
  assert.equal(normalizeSpokenNumberWords('दो, आठ।'), 'दो, आठ।');
});

test('does not reinterpret cardinal numbers or numeric decimals', () => {
  assert.equal(normalizeSpokenNumberWords('twenty eight'), 'twenty eight');
  assert.equal(normalizeSpokenNumberWords('2.8'), '2.8');
});

test('normalizes punctuation-separated phone digit words', () => {
  assert.equal(normalizeSpokenNumberWords('nine, eight, seven, six'), '9876');
  assert.equal(normalizeSpokenNumberWords('ஒன்பது, எட்டு, ஏழு'), '987');
});
