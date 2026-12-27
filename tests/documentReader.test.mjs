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


import { parseExcelBase64 } from '../src/core/documentReader.js';

function makeXlsx({ sheetNames = ['Sheet1'], sheets = {} } = {}) {
  return {
    read: () => ({ SheetNames: sheetNames, Sheets: sheets }),
    utils: {
      decode_range(reference) {
        const match = reference.match(/^(\d+):(\d+)$/);
        if (!match) throw new Error('Invalid range');
        return { s: { r: 0, c: 0 }, e: { r: Number(match[2]), c: 0 } };
      },
      sheet_to_json(_worksheet, options) {
        const end = options.range?.e?.r ?? 0;
        return Array.from({ length: end + 1 }, (_, index) => ['row ' + index]);
      },
    },
  };
}

test('rejects empty Excel input and workbooks without sheets', () => {
  assert.throws(() => parseExcelBase64('', makeXlsx()), /data is empty/i);
  assert.throws(
    () => parseExcelBase64('eA==', makeXlsx({ sheetNames: [] })),
    /does not contain any sheets/i,
  );
});

test('reports missing Excel worksheet content clearly', () => {
  assert.throws(
    () => parseExcelBase64('eA==', makeXlsx({ sheets: {} })),
    /sheet content is missing/i,
  );
});

test('returns empty preview for a valid empty Excel sheet', () => {
  const xlsx = makeXlsx({ sheets: { Sheet1: {} } });
  assert.deepEqual(parseExcelBase64('eA==', xlsx), [
    { sheetName: 'Sheet1', preview: '', rowCount: 0 },
  ]);
});

test('limits Excel row materialization to 100 rows while reporting total row count', () => {
  const xlsx = makeXlsx({ sheets: { Sheet1: { '!ref': '0:999' } } });
  const [sheet] = parseExcelBase64('eA==', xlsx);
  assert.equal(sheet.rowCount, 1000);
  assert.equal(sheet.preview.split('\n').length, 100);
  assert.ok(sheet.preview.endsWith('row 99'));
});


test('limits CSV row materialization while retaining one extra row for preview notice', () => {
  const input = Array.from({ length: 250 }, (_, index) => 'row ' + index).join('\n');
  const rows = parseCsvRows(input, 101);
  assert.equal(rows.length, 101);
  assert.deepEqual(rows[0], ['row 0']);
  assert.deepEqual(rows[100], ['row 100']);
});

test('continues validating CSV quotes after the row storage limit', () => {
  assert.throws(
    () => parseCsvRows('one\ntwo\n"unfinished', 1),
    /unclosed quoted field/i,
  );
});

test('rejects invalid CSV row limits', () => {
  assert.throws(() => parseCsvRows('a,b', 0), /positive integer/i);
});

test('rejects DOCX XML larger than the safe parsing limit', () => {
  assert.throws(
    () => parseDocxText(new ArrayBuffer(0), () => ({ 'word/document.xml': new Uint8Array() }), () => 'x'.repeat(2_000_001)),
    /safe 2 MB text limit/i,
  );
});

test('rejects Excel workbooks with too many sheets', () => {
  const sheetNames = Array.from({ length: 51 }, (_, index) => 'Sheet' + index);
  const sheets = Object.fromEntries(sheetNames.map((name) => [name, {}]));
  assert.throws(
    () => parseExcelBase64('eA==', makeXlsx({ sheetNames, sheets })),
    /50-sheet preview limit/i,
  );
});

test('rejects Excel ranges outside supported worksheet bounds', () => {
  const xlsx = makeXlsx({ sheets: { Sheet1: { '!ref': '0:999' } } });
  xlsx.utils.decode_range = () => ({ s: { r: 0, c: 0 }, e: { r: 10, c: 16384 } });
  assert.throws(() => parseExcelBase64('eA==', xlsx), /range is invalid/i);
});
