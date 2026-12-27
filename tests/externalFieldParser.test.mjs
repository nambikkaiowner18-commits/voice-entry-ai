import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFocusedFieldUtterance,
  validateFocusedFieldValue,
} from '../src/core/externalFieldParser.js';

test('removes only an explicit matching English field prefix', () => {
  assert.equal(parseFocusedFieldUtterance('Name', 'Name: Arun Kumar'), 'Arun Kumar');
  assert.equal(parseFocusedFieldUtterance('Age', 'set Age to 28'), '28');
  assert.equal(parseFocusedFieldUtterance('Age', 'Age is 28'), '28');
});

test('preserves plain values and prefixes that do not match the focused field', () => {
  assert.equal(parseFocusedFieldUtterance('Name', 'Arun Kumar'), 'Arun Kumar');
  assert.equal(parseFocusedFieldUtterance('Age', 'Name: Arun'), 'Name: Arun');
  assert.equal(parseFocusedFieldUtterance('', '9876543210'), '9876543210');
});

test('recognizes Tamil and Hindi field labels followed by mixed-language values', () => {
  assert.equal(parseFocusedFieldUtterance('வயது', 'வயது two eight'), 'two eight');
  assert.equal(parseFocusedFieldUtterance('उम्र', 'उम्र இரண்டு எட்டு'), 'இரண்டு எட்டு');
  assert.equal(parseFocusedFieldUtterance('முகவரி', 'முகவரி: 12 Main Street'), '12 Main Street');
});

test('does not strip a different field label or ordinary text accidentally', () => {
  assert.equal(parseFocusedFieldUtterance('வயது', 'பெயர் Arun'), 'பெயர் Arun');
  assert.equal(parseFocusedFieldUtterance('Name', 'Arun Kumar'), 'Arun Kumar');
});

test('escapes punctuation in a field hint before matching it', () => {
  assert.equal(parseFocusedFieldUtterance('E-mail (work)', 'E-mail (work): user@example.com'), 'user@example.com');
});

test('normalizes Tamil digit words and Tamil Unicode digits for numeric fields', () => {
  assert.deepEqual(validateFocusedFieldValue('number', 'இரண்டு எட்டு'), { value: '28', error: null });
  assert.deepEqual(validateFocusedFieldValue('number', '௨௮'), { value: '28', error: null });
});

test('normalizes English and Hindi digit-by-digit words for numeric fields', () => {
  assert.deepEqual(validateFocusedFieldValue('number', 'two eight'), { value: '28', error: null });
  assert.deepEqual(validateFocusedFieldValue('number', 'दो आठ'), { value: '28', error: null });
});

test('does not guess compound spoken-number grammar', () => {
  assert.notEqual(validateFocusedFieldValue('number', 'twenty eight').error, null);
  assert.notEqual(validateFocusedFieldValue('number', 'இருபத்தெட்டு').error, null);
  assert.notEqual(validateFocusedFieldValue('number', 'अट्ठाईस').error, null);
});

test('normalizes spoken digits before phone length validation', () => {
  assert.deepEqual(validateFocusedFieldValue('phone', 'ஒன்பது எட்டு ஏழு ஆறு ஐந்து நான்கு மூன்று இரண்டு ஒன்று பூஜ்ஜியம்'), {
    value: '9876543210',
    error: null,
  });
  assert.deepEqual(validateFocusedFieldValue('phone', '९८७६५४३२१०'), {
    value: '9876543210',
    error: null,
  });
});

test('rejects phone values outside the supported digit count', () => {
  assert.notEqual(validateFocusedFieldValue('phone', '12345').error, null);
  assert.notEqual(validateFocusedFieldValue('phone', '1234567890123456').error, null);
});

test('validates email and website fields without altering their values', () => {
  assert.deepEqual(validateFocusedFieldValue('email', 'user@example.com'), {
    value: 'user@example.com',
    error: null,
  });
  assert.notEqual(validateFocusedFieldValue('email', 'not-an-email').error, null);
  assert.deepEqual(validateFocusedFieldValue('url', 'https://example.com/form'), {
    value: 'https://example.com/form',
    error: null,
  });
  assert.notEqual(validateFocusedFieldValue('url', 'not a website').error, null);
});

test('rejects external field values longer than the native insertion limit', () => {
  const result = validateFocusedFieldValue('text', 'a'.repeat(4001));
  assert.equal(result.value, '');
  assert.notEqual(result.error, null);
});

test('keeps ordinary text values unchanged and rejects empty values', () => {
  assert.deepEqual(validateFocusedFieldValue('text', 'அருண் குமார்'), {
    value: 'அருண் குமார்',
    error: null,
  });
  assert.notEqual(validateFocusedFieldValue('number', '').error, null);
});
