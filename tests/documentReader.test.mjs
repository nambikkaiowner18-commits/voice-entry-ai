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

import { parseDocxText } from '../src/core/documentReader.js';

function parseDocxXml(xml) {
  return parseDocxText(
    new ArrayBuffer(0),
    () => ({ 'word/document.xml': new Uint8Array() }),
    () => xml,
  );
}

test('preserves DOCX tabs and explicit line breaks', () => {
  assert.equal(
    parseDocxXml('<w:document><w:p><w:r><w:t>Name:</w:t><w:tab/><w:t>Arun</w:t><w:br/><w:t>Age: 28</w:t></w:r></w:p></w:document>'),
    'Name:\tArun\nAge: 28',
  );
});

test('decodes DOCX supplementary Unicode numeric entities without truncation', () => {
  assert.equal(
    parseDocxXml('<w:document><w:p><w:r><w:t>&#128512; &#x1F680;</w:t></w:r></w:p></w:document>'),
    '😀 🚀',
  );
});

test('replaces invalid DOCX numeric Unicode entities safely', () => {
  assert.equal(
    parseDocxXml('<w:document><w:p><w:r><w:t>&#0; &#xD800; &#x110000;</w:t></w:r></w:p></w:document>'),
    '\uFFFD \uFFFD \uFFFD',
  );
});

test('reports a clear error when DOCX has no main document part', () => {
  assert.throws(
    () => parseDocxText(new ArrayBuffer(0), () => ({}), () => ''),
    /DOCX document content was not found/i,
  );
});
