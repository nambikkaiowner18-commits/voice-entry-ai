import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OCR_SCRIPT_OPTIONS,
  OCR_UNSUPPORTED_SCRIPTS,
  getOcrScriptOption,
} from '../src/core/ocrScripts.js';

test('exposes only script models supported by the installed ML Kit wrapper', () => {
  assert.deepEqual(
    OCR_SCRIPT_OPTIONS.map((option) => option.script),
    ['Latin', 'Devanagari', 'Chinese', 'Japanese', 'Korean'],
  );
});

test('keeps Tamil clearly marked unsupported rather than silently using Latin', () => {
  assert.equal(OCR_UNSUPPORTED_SCRIPTS.some((option) => option.key === 'TAMIL'), true);
  assert.match(OCR_UNSUPPORTED_SCRIPTS[0].reason, /தமிழ்/);
  assert.equal(getOcrScriptOption('TAMIL').key, 'LATIN');
});

test('falls back to Latin for unknown script keys', () => {
  assert.equal(getOcrScriptOption('UNKNOWN').key, 'LATIN');
});

test('returns the requested supported script option', () => {
  assert.equal(getOcrScriptOption('DEVANAGARI').script, 'Devanagari');
});
