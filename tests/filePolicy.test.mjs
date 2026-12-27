import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_FILE_SIZE,
  getAllowedMimeTypes,
  validatePickedFile,
} from '../src/core/filePolicy.js';

test('allows supported plain-text documents', () => {
  assert.ok(getAllowedMimeTypes().includes('text/plain'));
  assert.equal(validatePickedFile({
    name: 'notes.txt',
    mimeType: 'text/plain',
    size: 120,
  }).valid, true);
});

test('rejects unsupported MIME types', () => {
  const result = validatePickedFile({
    name: 'payload.exe',
    mimeType: 'application/x-msdownload',
    size: 120,
  });
  assert.equal(result.valid, false);
});

test('accepts supported files when picker omits optional size metadata', () => {
  const result = validatePickedFile({
    name: 'document.pdf',
    mimeType: 'application/pdf',
  });
  assert.equal(result.valid, true);
});

test('rejects invalid supplied size metadata', () => {
  for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(validatePickedFile({
      name: 'document.pdf',
      mimeType: 'application/pdf',
      size,
    }).valid, false);
  }
});

test('rejects files larger than the configured limit', () => {
  const result = validatePickedFile({
    name: 'large.pdf',
    mimeType: 'application/pdf',
    size: DEFAULT_MAX_FILE_SIZE + 1,
  });
  assert.equal(result.valid, false);
});

test('supports a caller-provided MIME allowlist', () => {
  const result = validatePickedFile({
    name: 'notes.txt',
    mimeType: 'text/plain',
    size: 12,
  }, { allowedMimeTypes: ['application/pdf'] });
  assert.equal(result.valid, false);
});
