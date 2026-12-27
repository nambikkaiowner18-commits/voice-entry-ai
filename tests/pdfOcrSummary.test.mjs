import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfOcrSummary,
  PDF_OCR_MAX_CHARS,
  PDF_OCR_MAX_PAGES,
} from '../src/core/pdfOcrSummary.js';

test('keeps readable pages when another page OCR fails', () => {
  const result = buildPdfOcrSummary([
    { pageNumber: 1, text: 'Name: Arun' },
    { pageNumber: 2, error: true },
    { pageNumber: 3, text: 'Age: 28' },
  ], 3);
  assert.equal(result.text, 'PAGE 1\nName: Arun\n\nPAGE 3\nAge: 28');
  assert.deepEqual(result.failedPageNumbers, [2]);
  assert.equal(result.hasText, true);
});

test('reports pages where OCR returned no text separately from failures', () => {
  const result = buildPdfOcrSummary([
    { pageNumber: 1, text: '' },
    { pageNumber: 2, error: true },
  ], 2);
  assert.deepEqual(result.emptyPageNumbers, [1]);
  assert.deepEqual(result.failedPageNumbers, [2]);
  assert.equal(result.hasText, false);
});

test('limits processing to the configured page cap', () => {
  const pages = Array.from({ length: PDF_OCR_MAX_PAGES + 5 }, (_, index) => ({
    pageNumber: index + 1,
    text: 'Page ' + (index + 1),
  }));
  const result = buildPdfOcrSummary(pages, pages.length);
  assert.equal(result.pagesToRead, PDF_OCR_MAX_PAGES);
  assert.equal(result.text.includes('PAGE 30\nPage 30'), true);
  assert.equal(result.text.includes('PAGE 31\nPage 31'), false);
});

test('limits the editable OCR preview without altering page status', () => {
  const result = buildPdfOcrSummary([
    { pageNumber: 1, text: 'x'.repeat(PDF_OCR_MAX_CHARS + 20) },
    { pageNumber: 2, error: true },
  ], 2);
  assert.equal(result.text.length, PDF_OCR_MAX_CHARS);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.failedPageNumbers, [2]);
});

test('handles invalid counts and non-array page results safely', () => {
  const result = buildPdfOcrSummary(null, -4);
  assert.equal(result.totalPages, 0);
  assert.equal(result.pagesToRead, 0);
  assert.equal(result.text, '');
});


test('ignores malformed and duplicate page results without crashing or duplicating text', () => {
  const result = buildPdfOcrSummary([
    null,
    { pageNumber: 1, text: 'Name: Arun' },
    { pageNumber: 1, text: 'Name: Duplicate' },
    { pageNumber: 2, text: 123 },
  ], 2);
  assert.equal(result.text, 'PAGE 1\\nName: Arun');
  assert.deepEqual(result.emptyPageNumbers, [2]);
});

test('keeps the summary bounded while processing later page statuses', () => {
  const result = buildPdfOcrSummary([
    { pageNumber: 1, text: 'A'.repeat(20) },
    { pageNumber: 2, text: 'B'.repeat(20) },
    { pageNumber: 3, error: true },
  ], 3, 3, 25);
  assert.equal(result.text.length, 25);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.failedPageNumbers, [3]);
});
