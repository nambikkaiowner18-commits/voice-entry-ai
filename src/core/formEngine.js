// Platform-independent form engine. Keep this module free of React Native APIs
// so the same rules can be reused by voice, OCR, manual entry, and web forms.

export const FIELD_TYPES = Object.freeze({
  TEXT: 'text',
  NUMBER: 'number',
  EMAIL: 'email',
  PHONE: 'phone',
  DATE: 'date',
  CHOICE: 'choice',
});

export function createForm({ id, title, fields }) {
  if (!id || !title || !Array.isArray(fields)) {
    throw new Error('A form needs an id, title, and fields array.');
  }

  const seen = new Set();
  const safeFields = fields.map((field) => {
    if (!field.id || !field.label || seen.has(field.id)) {
      throw new Error('Every field needs a unique id and a label.');
    }
    seen.add(field.id);
    return {
      id: String(field.id),
      label: String(field.label),
      type: Object.values(FIELD_TYPES).includes(field.type) ? field.type : FIELD_TYPES.TEXT,
      required: Boolean(field.required),
      aliases: Array.isArray(field.aliases) ? field.aliases.map(String) : [],
      options: Array.isArray(field.options) ? field.options.map(String) : [],
      value: field.value == null ? '' : String(field.value),
    };
  });

  return { id: String(id), title: String(title), fields: safeFields };
}

// Convert common Unicode decimal digits to ASCII before validating or storing
// numeric values. This supports numeral glyphs without guessing spoken number words.
export function normalizeSpokenDigits(value = '') {
  const digitBlocks = [
    0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6,
    0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50,
    0x0ed0, 0x1040,
  ];
  return Array.from(String(value ?? '').normalize('NFKC'), (character) => {
    const codePoint = character.codePointAt(0);
    const block = digitBlocks.find((start) => codePoint >= start && codePoint <= start + 9);
    return block === undefined ? character : String(codePoint - block);
  }).join('');
}

export function normalizePhrase(value = '') {
  return String(value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[.,!?;:()[\]{}"'’‘”“]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Deliberately use exact normalized label/alias matches. Guessing a field from
// loose keyword overlap can put personal data into the wrong place.
export function findFieldBySpokenLabel(form, spokenLabel) {
  const phrase = normalizePhrase(spokenLabel);
  if (!phrase) return null;

  const matches = form.fields.filter((field) => {
    const labels = [field.label, ...field.aliases].map(normalizePhrase);
    return labels.includes(phrase);
  });

  return matches.length === 1 ? matches[0] : null;
}

export function validateField(field, rawValue) {
  const raw = String(rawValue ?? '').trim();
  const value = [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(field.type)
    ? normalizeSpokenDigits(raw)
    : raw;
  if (field.required && !value) return 'இந்த விவரம் கட்டாயம்.';

  if (!value) return null;

  if (field.type === FIELD_TYPES.EMAIL &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'சரியான Email முகவரியை உள்ளிடுங்கள்.';
  }

  if (field.type === FIELD_TYPES.PHONE) {
    const digitCount = value.replace(/\D/g, '').length;
    if (!/^\+?[0-9\s()-]{7,20}$/.test(value) || digitCount < 7 || digitCount > 15) {
      return 'சரியான தொலைபேசி எண்ணை உள்ளிடுங்கள்.';
    }
  }

  if (field.type === FIELD_TYPES.NUMBER && !/^-?\d+(\.\d+)?$/.test(value)) {
    return 'எண்ணை மட்டும் உள்ளிடுங்கள்.';
  }

  if (field.type === FIELD_TYPES.CHOICE &&
      field.options.length && !field.options.includes(value)) {
    return 'கொடுக்கப்பட்ட தேர்வுகளில் ஒன்றைத் தேர்ந்தெடுக்கவும்.';
  }

  return null;
}

// Extract conservative OCR suggestions from explicit label/value lines only.
// Every result is a suggestion requiring user confirmation; unmatched text is ignored.
export function suggestFieldsFromOcr(form, rawText) {
  if (!form || !Array.isArray(form.fields)) return [];
  const suggestions = [];
  const seen = new Set();
  const lines = String(rawText ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const match = line.match(/^(.{1,80}?)\s*(?::|：|=|\t|\s[-–—]\s)\s*(.+)$/);
    if (!match) continue;
    const spokenLabel = normalizePhrase(match[1]);
    const rawValue = match[2].trim();
    if (!spokenLabel || !rawValue) continue;

    // OCR libraries may return replacement glyphs or hidden control characters
    // when recognition is uncertain. Do not turn those into field suggestions.
    // This is a conservative safety filter, not an OCR confidence score.
    if (
      rawValue.length > 250 ||
      rawValue.includes('\uFFFD') ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(rawValue)
    ) continue;

    const matches = form.fields.filter((field) => {
      const labels = [field.label, ...(Array.isArray(field.aliases) ? field.aliases : [])]
        .flatMap((label) => String(label).split(/[\/|]/))
        .map(normalizePhrase);
      return labels.includes(spokenLabel);
    });
    if (matches.length !== 1 || seen.has(matches[0].id)) continue;
    const field = matches[0];
    const value = [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(field.type)
      ? normalizeSpokenDigits(rawValue)
      : rawValue;
    const error = validateField(field, value);
    suggestions.push({
      matched: true,
      fieldId: field.id,
      fieldLabel: field.label,
      value,
      valid: !error,
      error,
      requiresConfirmation: true,
      source: 'ocr',
    });
    seen.add(field.id);
  }
  return suggestions;
}

export function validateForm(form, values = {}) {
  const errors = {};
  for (const field of form.fields) {
    const error = validateField(field, values[field.id] ?? field.value);
    if (error) errors[field.id] = error;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

// Returns a suggestion only; the app must show it to the user for review
// before changing or submitting a form.
export function suggestFieldValue(form, spokenLabel, spokenValue) {
  const field = findFieldBySpokenLabel(form, spokenLabel);
  if (!field) {
    return {
      matched: false,
      reason: 'பொருந்தும் Field தெளிவாகக் கிடைக்கவில்லை. சரியான Field-ஐத் தேர்ந்தெடுக்கவும்.',
    };
  }

  const rawValue = String(spokenValue ?? '').trim();
  const value = [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(field.type)
    ? normalizeSpokenDigits(rawValue)
    : rawValue;
  const error = validateField(field, value);
  return {
    matched: true,
    fieldId: field.id,
    fieldLabel: field.label,
    value,
    valid: !error,
    error,
    requiresConfirmation: true,
  };
}
