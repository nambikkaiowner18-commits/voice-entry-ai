import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForm,
  FIELD_TYPES,
  suggestFieldsFromOcr,
  protectExistingOcrSuggestions,
} from '../src/core/formEngine.js';

const form = createForm({
  id: 'ocr-test',
  title: 'OCR Test Form',
  fields: [
    { id: 'fullName', label: 'Full Name', aliases: ['Name', 'பெயர்'], type: FIELD_TYPES.TEXT },
    { id: 'age', label: 'Age', aliases: ['வயது'], type: FIELD_TYPES.NUMBER },
    { id: 'phone', label: 'Mobile Number', aliases: ['Phone', 'மொபைல் எண்'], type: FIELD_TYPES.PHONE },
    { id: 'email', label: 'Email', type: FIELD_TYPES.EMAIL },
    { id: 'address', label: 'Address', aliases: ['முகவரி'], type: FIELD_TYPES.TEXT },
  ],
});

test('maps exact English and Tamil labels and requires confirmation', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name: Arun\nவயது: 28');
  assert.equal(suggestions.length, 2);
  assert.deepEqual(
    suggestions.map(({ fieldId, value, valid, requiresConfirmation }) => ({
      fieldId, value, valid, requiresConfirmation,
    })),
    [
      { fieldId: 'fullName', value: 'Arun', valid: true, requiresConfirmation: true },
      { fieldId: 'age', value: '28', valid: true, requiresConfirmation: true },
    ],
  );
});

test('normalizes supported Unicode digits before number and phone validation', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Age: ௨௮\nPhone: ٩٨٧٦٥٤٣٢١٠');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.valid, true);
  assert.equal(suggestions.find((item) => item.fieldId === 'phone')?.value, '9876543210');
  assert.equal(suggestions.find((item) => item.fieldId === 'phone')?.valid, true);
});

test('does not guess when the same field has conflicting OCR readings', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name: Arun\nName: Arjun');
  assert.equal(suggestions.some((item) => item.fieldId === 'fullName'), false);
});

test('keeps a field suggestion when repeated OCR readings agree', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name: Arun\nName: Arun');
  assert.equal(suggestions.filter((item) => item.fieldId === 'fullName').length, 1);
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'Arun');
});

test('ignores unknown labels and does not use partial keyword guesses', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Customer Name: Arun\nAge Group: 28');
  assert.deepEqual(suggestions, []);
});

test('ignores OCR values with replacement glyphs or hidden control characters', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name: Ar\uFFFDun\nAge: 2\u00008',
  );
  assert.deepEqual(suggestions, []);
});

test('keeps invalid recognized values visible for review but marks them invalid', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Age: twenty eight\nPhone: 123');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.valid, false);
  assert.equal(suggestions.find((item) => item.fieldId === 'phone')?.valid, false);
  assert.equal(suggestions.every((item) => item.requiresConfirmation), true);
});

test('does not map the same OCR label to multiple form fields', () => {
  const ambiguousForm = createForm({
    id: 'ambiguous',
    title: 'Ambiguous Form',
    fields: [
      { id: 'first', label: 'Name', type: FIELD_TYPES.TEXT },
      { id: 'second', label: 'Name', type: FIELD_TYPES.TEXT },
    ],
  });
  assert.deepEqual(suggestFieldsFromOcr(ambiguousForm, 'Name: Arun'), []);
});

test('limits OCR input to the documented character and line caps', () => {
  const tooLate = 'Name: Arun\n' + Array.from({ length: 510 }, () => 'Unknown: value').join('\n');
  assert.equal(suggestFieldsFromOcr(form, tooLate).length, 1);
  const beyondCharacterLimit = 'Unknown: ' + 'x'.repeat(30000) + '\nName: Arun';
  assert.deepEqual(suggestFieldsFromOcr(form, beyondCharacterLimit), []);
});


test('maps clearly labeled pipe-separated tables by exact header columns', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    '| Name | Age | Phone |\n| --- | --- | --- |\n| Arun | ௨௮ | ٩٨٧٦٥٤٣٢١٠ |',
  );
  assert.deepEqual(
    suggestions.map(({ fieldId, value, valid, requiresConfirmation }) => ({
      fieldId, value, valid, requiresConfirmation,
    })),
    [
      { fieldId: 'fullName', value: 'Arun', valid: true, requiresConfirmation: true },
      { fieldId: 'age', value: '28', valid: true, requiresConfirmation: true },
      { fieldId: 'phone', value: '9876543210', valid: true, requiresConfirmation: true },
    ],
  );
});

test('maps tab-separated tables and Tamil field headers conservatively', () => {
  const suggestions = suggestFieldsFromOcr(form, 'பெயர்\tவயது\nஅருண்\t௨௮');
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'அருண்');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});

test('does not guess table values when rows have mismatched columns', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name | Age | Phone\nArun | 28');
  assert.deepEqual(suggestions, []);
});

test('does not map tables with fewer than two exact known headers', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name | City\nArun | Chennai');
  assert.deepEqual(suggestions, []);
});

test('omits fields with conflicting values across table rows', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name | Age\nArun | 28\nArjun | 29',
  );
  assert.equal(suggestions.some((item) => item.fieldId === 'fullName'), false);
  assert.equal(suggestions.some((item) => item.fieldId === 'age'), false);
});


test('marks conflicting OCR values instead of replacing values already entered', () => {
  const suggestions = protectExistingOcrSuggestions(
    suggestFieldsFromOcr(form, 'Name: Arun\nAge: 28'),
    { fullName: 'Arjun', age: '30' },
  );
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.conflict, true);
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.existingValue, 'Arjun');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.conflict, true);
});

test('marks identical OCR values as already present and avoids unnecessary replacement', () => {
  const suggestions = protectExistingOcrSuggestions(
    suggestFieldsFromOcr(form, 'Name: Arun\nAge: 28'),
    { fullName: 'Arun', age: '28' },
  );
  assert.equal(suggestions.every((item) => item.alreadyPresent), true);
  assert.equal(suggestions.some((item) => item.conflict), false);
});

test('compares normalized Unicode digits for existing number and phone values', () => {
  const suggestions = protectExistingOcrSuggestions(
    suggestFieldsFromOcr(form, 'Age: ௨௮\nPhone: ٩٨٧٦٥٤٣٢١٠'),
    { age: '28', phone: '9876543210' },
  );
  assert.equal(suggestions.every((item) => item.alreadyPresent), true);
});

test('allows OCR suggestions for empty fields without marking conflicts', () => {
  const suggestions = protectExistingOcrSuggestions(
    suggestFieldsFromOcr(form, 'Name: Arun'),
    {},
  );
  assert.equal(suggestions[0].conflict, false);
  assert.equal(suggestions[0].alreadyPresent, false);
});


test('joins immediate unlabeled continuation lines for address fields only', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Address: 12 Main Street\nChennai\nTamil Nadu\nAge: 28',
  );
  assert.equal(
    suggestions.find((item) => item.fieldId === 'address')?.value,
    '12 Main Street Chennai Tamil Nadu',
  );
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});

test('does not append a new labelled line to the preceding address', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Address: 12 Main Street\nCity: Chennai');
  assert.equal(suggestions.find((item) => item.fieldId === 'address')?.value, '12 Main Street');
  assert.equal(suggestions.some((item) => item.fieldId === 'address' && item.value.includes('City')), false);
});

test('keeps table address cells separate from following free text', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name | Address\nArun | 12 Main Street\nChennai',
  );
  assert.equal(suggestions.find((item) => item.fieldId === 'address')?.value, '12 Main Street');
});

test('omits an address when separate OCR blocks produce conflicting readings', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Address: 12 Main Street\nChennai\nAddress: 14 Lake Road',
  );
  assert.equal(suggestions.some((item) => item.fieldId === 'address'), false);
});

test('does not extend an address beyond the 250-character OCR value limit', () => {
  const firstLine = 'x'.repeat(245);
  const suggestions = suggestFieldsFromOcr(form, `Address: ${firstLine}\nChennai`);
  assert.equal(suggestions.find((item) => item.fieldId === 'address')?.value, firstLine);
});


test('splits multiple exact labelled fields found on one OCR line', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name: Arun Age: 28 Phone: 9876543210',
  );
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'Arun');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
  assert.equal(suggestions.find((item) => item.fieldId === 'phone')?.value, '9876543210');
});

test('does not silently choose between repeated inline readings for one field', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Name: Arun Name: Arjun Age: 28');
  assert.equal(suggestions.some((item) => item.fieldId === 'fullName'), false);
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});

test('keeps an inline address label eligible for its following continuation line', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name: Arun Address: 12 Main Street\nChennai',
  );
  assert.equal(
    suggestions.find((item) => item.fieldId === 'address')?.value,
    '12 Main Street Chennai',
  );
});


test('rejects a known field value that would absorb an unknown inline label', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name: Arun City: Chennai Age: 28',
  );
  assert.equal(suggestions.some((item) => item.fieldId === 'fullName'), false);
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});

test('rejects a known field value when an unknown label appears at the end', () => {
  const suggestions = suggestFieldsFromOcr(
    form,
    'Name: Arun Age: 28 City: Chennai',
  );
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'Arun');
  assert.equal(suggestions.some((item) => item.fieldId === 'age'), false);
});


test('matches case-insensitive inline field labels', () => {
  const suggestions = suggestFieldsFromOcr(form, 'NAME: Arun AGE: 28');
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'Arun');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});

test('matches full-width compatibility English labels without corrupting value offsets', () => {
  const suggestions = suggestFieldsFromOcr(form, 'Ｎａｍｅ: Arun Ａｇｅ: 28');
  assert.equal(suggestions.find((item) => item.fieldId === 'fullName')?.value, 'Arun');
  assert.equal(suggestions.find((item) => item.fieldId === 'age')?.value, '28');
});


import { parsePdfFormVoiceCommand } from '../src/core/pdfVoiceMapper.js';

const pdfTestFields = [
  { name: 'Age', type: 'number', readOnly: false },
  { name: 'Phone', type: 'phone', readOnly: false },
  { name: 'Color', type: 'combobox', options: ['Red', 'Blue'], readOnly: false },
];

test('PDF number fields use shared numeric validation', () => {
  const valid = parsePdfFormVoiceCommand(pdfTestFields, 'Age is 28');
  assert.equal(valid.valid, true);
  assert.equal(valid.value, '28');
  const invalid = parsePdfFormVoiceCommand(pdfTestFields, 'Age is twenty eight');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

test('PDF phone fields normalize Unicode digits and use shared phone validation', () => {
  const valid = parsePdfFormVoiceCommand(pdfTestFields, 'Phone ९८७६५४३२१०');
  assert.equal(valid.valid, true);
  assert.equal(valid.value, '9876543210');
  const invalid = parsePdfFormVoiceCommand(pdfTestFields, 'Phone 123');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

test('PDF choice fields preserve canonical options and reject unknown values', () => {
  const valid = parsePdfFormVoiceCommand(pdfTestFields, 'Color is red');
  assert.equal(valid.valid, true);
  assert.equal(valid.value, 'Red');
  const invalid = parsePdfFormVoiceCommand(pdfTestFields, 'Color is Green');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

import {
  parseFocusedFieldUtterance,
  validateFocusedFieldValue,
} from '../src/core/externalFieldParser.js';
import { normalizeSpokenNumberWords, validateField } from '../src/core/formEngine.js';
import { parseVoiceFieldCommand } from '../src/core/voiceFormParser.js';

test('external field parser strips only the matching focused-field prefix', () => {
  assert.equal(parseFocusedFieldUtterance('Name', 'Name is Arun'), 'Arun');
  assert.equal(parseFocusedFieldUtterance('Name', 'set Name to Arun'), 'Arun');
  assert.equal(parseFocusedFieldUtterance('Email', 'Name is Arun'), 'Name is Arun');
  assert.equal(parseFocusedFieldUtterance('Name', 'Arun Kumar'), 'Arun Kumar');
});

test('external number and phone validation normalize multilingual digits', () => {
  assert.deepEqual(validateFocusedFieldValue('number', '௨௮'), { value: '28', error: null });
  assert.deepEqual(validateFocusedFieldValue('phone', '९८७६५४३२१०'), { value: '9876543210', error: null });
  assert.ok(validateFocusedFieldValue('number', 'twenty eight').error);
  assert.ok(validateFocusedFieldValue('phone', '123').error);
});

test('external email and URL validation reject malformed values', () => {
  assert.equal(validateFocusedFieldValue('email', 'arun@example.com').error, null);
  assert.ok(validateFocusedFieldValue('email', 'arun@').error);
  assert.equal(validateFocusedFieldValue('url', 'https://example.com').error, null);
  assert.ok(validateFocusedFieldValue('url', 'not a website').error);
});

test('PDF voice parser accepts explicit set-to commands and bare field prefixes', () => {
  const setTo = parsePdfFormVoiceCommand(pdfTestFields, 'set Age to 28');
  assert.equal(setTo.matched, true);
  assert.equal(setTo.fieldName, 'Age');
  assert.equal(setTo.value, '28');
  assert.equal(setTo.valid, true);

  const barePrefix = parsePdfFormVoiceCommand(pdfTestFields, 'Age 29');
  assert.equal(barePrefix.matched, true);
  assert.equal(barePrefix.value, '29');
  assert.equal(barePrefix.valid, true);
});

test('PDF voice parser refuses duplicate field names instead of choosing the first', () => {
  const duplicateFields = [
    { name: 'Name', type: 'text', readOnly: false },
    { name: 'Name', type: 'text', readOnly: false },
  ];
  const result = parsePdfFormVoiceCommand(duplicateFields, 'Name is Arun');
  assert.equal(result.matched, false);
  assert.match(result.reason, /ஒன்றுக்கு மேற்பட்ட Fields/);
});

test('PDF voice parser chooses the most specific matching field label', () => {
  const fields = [
    { name: 'Name', type: 'text', readOnly: false },
    { name: 'Full Name', type: 'text', readOnly: false },
  ];
  const result = parsePdfFormVoiceCommand(fields, 'Full Name is Arun Kumar');
  assert.equal(result.matched, true);
  assert.equal(result.fieldName, 'Full Name');
  assert.equal(result.value, 'Arun Kumar');
});

test('PDF voice parser preserves Unicode field labels and values', () => {
  const fields = [
    { name: 'பெயர்', type: 'text', readOnly: false },
  ];
  const result = parsePdfFormVoiceCommand(fields, 'பெயர்: அருண் குமார்');
  assert.equal(result.matched, true);
  assert.equal(result.fieldName, 'பெயர்');
  assert.equal(result.value, 'அருண் குமார்');
});

test('spoken digit words normalize conservatively across English Tamil and Hindi', () => {
  assert.equal(normalizeSpokenNumberWords('one two three zero'), '1230');
  assert.equal(normalizeSpokenNumberWords('ஒன்று இரண்டு மூன்று'), '123');
  assert.equal(normalizeSpokenNumberWords('एक दो तीन'), '123');
  assert.equal(normalizeSpokenNumberWords('twenty eight'), 'twenty eight');
  assert.equal(normalizeSpokenNumberWords('one hundred'), 'one hundred');
});

test('spoken digit words are normalized in number and phone validation', () => {
  assert.equal(validateFocusedFieldValue('number', 'two eight').value, '28');
  assert.equal(validateFocusedFieldValue('phone', 'nine eight seven six five four three two one zero').value, '9876543210');
  assert.equal(validateFocusedFieldValue('phone', 'ஒன்பது எட்டு ஏழு ஆறு ஐந்து நான்கு மூன்று இரண்டு ஒன்று பூஜ்ஜியம்').value, '9876543210');
  assert.equal(validateFocusedFieldValue('phone', 'नौ आठ सात छह पांच चार तीन दो एक शून्य').value, '9876543210');
});

test('shared number validation accepts spoken digit sequences but not guessed cardinal phrases', () => {
  const numberField = { type: FIELD_TYPES.NUMBER, required: false, options: [] };
  assert.equal(validateField(numberField, 'two eight'), null);
  assert.ok(validateField(numberField, 'twenty eight'));
});

test('form voice parser converts spoken digit-by-digit values before confirmation', () => {
  const voiceForm = createForm({
    id: 'spoken-digits',
    title: 'Spoken Digits',
    fields: [
      { id: 'age', label: 'Age', type: FIELD_TYPES.NUMBER },
      { id: 'phone', label: 'Phone', type: FIELD_TYPES.PHONE },
    ],
  });
  const age = parseVoiceFieldCommand(voiceForm, 'Age two eight');
  assert.equal(age.value, '28');
  assert.equal(age.valid, true);
  const phone = parseVoiceFieldCommand(voiceForm, 'Phone nine eight seven six five four three two one zero');
  assert.equal(phone.value, '9876543210');
  assert.equal(phone.valid, true);
});

test('PDF voice parser converts spoken digit-by-digit number and phone values', () => {
  const age = parsePdfFormVoiceCommand(pdfTestFields, 'Age two eight');
  assert.equal(age.value, '28');
  assert.equal(age.valid, true);
  const phone = parsePdfFormVoiceCommand(pdfTestFields, 'Phone nine eight seven six five four three two one zero');
  assert.equal(phone.value, '9876543210');
  assert.equal(phone.valid, true);
});
