import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvRows } from '../src/core/documentReader.js';

test('parses quoted CSV values containing commas', () => {
  assert.deepEqual(parseCsvRows('Name,Address\nArun,"12 Main Street, Chennai"'), [
    ['Name', 'Address'],
    ['Arun', '12 Main Street, Chennai'],
  ]);
});

test('parses escaped quote characters inside quoted CSV values', () => {
  assert.deepEqual(parseCsvRows('Name,Note\nArun,"He said ""hello"""'), [
    ['Name', 'Note'],
    ['Arun', 'He said "hello"'],
  ]);
});

test('rejects CSV input with an unclosed quoted field', () => {
  assert.throws(
    () => parseCsvRows('Name,Address\nArun,"12 Main Street, Chennai'),
    /unclosed quoted field/i,
  );
});
