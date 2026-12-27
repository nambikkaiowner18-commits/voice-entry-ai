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

// Convert spoken digit-by-digit words to digits only when every token is a
// recognized digit. This is intentionally conservative: it does not guess
// compound number grammar such as "twenty eight" or Tamil/Hindi number phrases.
const SPOKEN_DIGIT_WORDS = new Map([
  ['zero', '0'], ['oh', '0'], ['one', '1'], ['two', '2'], ['three', '3'],
  ['four', '4'], ['five', '5'], ['six', '6'], ['seven', '7'], ['eight', '8'], ['nine', '9'],
  ['பூஜ்ஜியம்', '0'], ['சுழியம்', '0'], ['ஒன்று', '1'], ['ஒரு', '1'],
  ['ரெண்டு', '2'], ['இரண்டு', '2'], ['மூன்று', '3'], ['நான்கு', '4'],
  ['ஐந்து', '5'], ['ஆறு', '6'], ['ஏழு', '7'], ['எட்டு', '8'], ['ஒன்பது', '9'],
  ['शून्य', '0'], ['जीरो', '0'], ['एक', '1'], ['दो', '2'], ['तीन', '3'],
  ['चार', '4'], ['पांच', '5'], ['पाँच', '5'], ['छह', '6'], ['छः', '6'],
  ['सात', '7'], ['आठ', '8'], ['नौ', '9'],
]);

export function normalizeSpokenNumberWords(value = '') {
  const raw = String(value ?? '').trim();
  if (!raw) return raw;
  // Speech recognizers often add commas or sentence punctuation between
  // digit words. Treat those as separators, but only convert when every
  // resulting token is a known digit word; decimal strings remain untouched.
  const tokens = raw.normalize('NFKC').toLocaleLowerCase()
    .split(/[\\s,;:|।॥-]+/)
    .map((token) => token.replace(/^[.!?]+|[.!?]+$/g, ''))
    .filter(Boolean);
  if (!tokens.length || tokens.some((token) => !SPOKEN_DIGIT_WORDS.has(token))) return raw;
  return tokens.map((token) => SPOKEN_DIGIT_WORDS.get(token)).join('');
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
    ? normalizeSpokenDigits(normalizeSpokenNumberWords(raw))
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
// Conflicting OCR lines for the same field are omitted instead of trusting the first.
export function suggestFieldsFromOcr(form, rawText) {
  if (!form || !Array.isArray(form.fields)) return [];
  const candidatesByField = new Map();
  const lines = String(rawText ?? '').slice(0, 30000)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 500);

  const findExactField = (rawLabel) => {
    const spokenLabel = normalizePhrase(rawLabel);
    if (!spokenLabel) return null;
    const matches = form.fields.filter((field) => {
      const labels = [field.label, ...(Array.isArray(field.aliases) ? field.aliases : [])]
        .flatMap((label) => String(label).split(/[\/|]/))
        .map(normalizePhrase);
      return labels.includes(spokenLabel);
    });
    return matches.length === 1 ? matches[0] : null;
  };

  const isSafeOcrValue = (rawValue) => (
    rawValue.length <= 250 &&
    !rawValue.includes('\uFFFD') &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(rawValue)
  );

  const addCandidate = (field, rawValue) => {
    const trimmedValue = String(rawValue ?? '').trim();
    if (!trimmedValue || !isSafeOcrValue(trimmedValue)) return;
    const value = [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(field.type)
      ? normalizeSpokenDigits(trimmedValue)
      : trimmedValue;
    const values = candidatesByField.get(field.id) || new Set();
    values.add(value);
    candidatesByField.set(field.id, values);
  };

  // Read only clearly delimited tables (pipe or tab separated). At least two
  // exact, unique form-field headers are required before any row is mapped.
  for (let rowIndex = 0; rowIndex < lines.length - 1; rowIndex += 1) {
    const headerLine = lines[rowIndex];
    const delimiter = headerLine.includes('|') ? '|' : headerLine.includes('\t') ? '\t' : null;
    if (!delimiter) continue;

    const splitCells = (line) => {
      const cells = line.split(delimiter).map((cell) => cell.trim());
      if (delimiter === '|' && cells.length > 1) {
        if (!cells[0]) cells.shift();
        if (!cells[cells.length - 1]) cells.pop();
      }
      return cells;
    };

    const headers = splitCells(headerLine);
    if (headers.length < 2) continue;
    const mappedHeaders = headers.map(findExactField);
    const mappedFields = mappedHeaders.filter(Boolean);
    const mappedIds = mappedFields.map((field) => field.id);
    if (mappedFields.length < 2 || new Set(mappedIds).size !== mappedIds.length) continue;

    let dataRowIndex = rowIndex + 1;
    if (delimiter === '|' && splitCells(lines[dataRowIndex]).every((cell) => /^:?-{3,}:?$/.test(cell))) {
      dataRowIndex += 1;
    }

    for (; dataRowIndex < lines.length; dataRowIndex += 1) {
      const rowLine = lines[dataRowIndex];
      if (!rowLine.includes(delimiter)) break;
      const cells = splitCells(rowLine);
      if (cells.length !== headers.length) break;
      for (let columnIndex = 0; columnIndex < mappedHeaders.length; columnIndex += 1) {
        const field = mappedHeaders[columnIndex];
        if (field) addCandidate(field, cells[columnIndex]);
      }
    }
  }

  const isAddressField = (field) => {
    const labels = [field.id, field.label, ...(Array.isArray(field.aliases) ? field.aliases : [])]
      .map(normalizePhrase);
    return labels.some((label) => /address|முகவரி|पता|ঠিকানা|주소/.test(label));
  };

  // Recognize multiple exact "Label: value" pairs on one OCR line only when
  // at least two known labels are present; otherwise use the single-line parser.
  const findInlineLabelSegments = (line) => {
    const matches = [];
    const lowerLine = line.normalize('NFKC').toLocaleLowerCase();
    // Keep offsets safe: if compatibility normalization changes string length,
    // fall back to the exact single-label parser instead of slicing wrong text.
    if (lowerLine.length !== line.length) return [];
    for (const field of form.fields) {
      const labels = [field.label, ...(Array.isArray(field.aliases) ? field.aliases : [])]
        .flatMap((label) => String(label).split(/[\/|]/))
        .map((label) => label.trim())
        .filter(Boolean);
      for (const label of labels) {
        const lowerLabel = label.normalize('NFKC').toLocaleLowerCase();
        if (lowerLabel.length !== label.length) continue;
        let fromIndex = 0;
        while (fromIndex < line.length) {
          const startIndex = lowerLine.indexOf(lowerLabel, fromIndex);
          if (startIndex < 0) break;
          const before = startIndex === 0 ? '' : line[startIndex - 1];
          let valueStart = startIndex + label.length;
          while (/\s/.test(line[valueStart] || '')) valueStart += 1;
          const separator = line[valueStart];
          if ((!before || /[\s,;]/.test(before)) && [':', '：', '='].includes(separator)) {
            valueStart += 1;
            while (/\s/.test(line[valueStart] || '')) valueStart += 1;
            matches.push({ field, start: startIndex, valueStart, labelLength: label.length });
          }
          fromIndex = startIndex + Math.max(1, label.length);
        }
      }
    }

    matches.sort((a, b) => a.start - b.start || b.labelLength - a.labelLength);
    const selected = [];
    for (const match of matches) {
      const previous = selected[selected.length - 1];
      if (previous && match.start < previous.valueStart) continue;
      if (previous && match.start === previous.start && match.field.id === previous.field.id) continue;
      selected.push(match);
    }
    if (selected.length < 2) return [];
    return selected.map((match, index) => {
      const value = line.slice(match.valueStart, selected[index + 1]?.start ?? line.length)
        .replace(/[,;\s]+$/, '').trim();
      // If a value contains another label-like marker that did not match a
      // known field, do not absorb that unknown label into this field.
      const hasUnknownLabelMarker = /(?:^|[\s,;])[^:：=]{1,40}[:：=]\s*\S/.test(value);
      return { field: match.field, value: hasUnknownLabelMarker ? '' : value };
    });
  };

  let pendingAddress = null;
  const flushPendingAddress = () => {
    if (pendingAddress) addCandidate(pendingAddress.field, pendingAddress.value);
    pendingAddress = null;
  };

  for (const line of lines) {
    // Table rows are handled only by the strict header-based parser.
    if (line.includes('|') || line.includes('\t')) {
      flushPendingAddress();
      continue;
    }

    const inlineSegments = findInlineLabelSegments(line);
    if (inlineSegments.length) {
      flushPendingAddress();
      for (const segment of inlineSegments) {
        if (pendingAddress) flushPendingAddress();
        if (!segment.value) continue;
        if (isAddressField(segment.field)) {
          pendingAddress = { field: segment.field, value: segment.value };
        } else {
          addCandidate(segment.field, segment.value);
        }
      }
      continue;
    }

    const match = line.match(/^(.{1,80}?)\s*(?::|：|=|\t|\s[-–—]\s)\s*(.+)$/);
    if (match) {
      flushPendingAddress();
      const field = findExactField(match[1]);
      if (!field) continue;
      if (isAddressField(field)) {
        pendingAddress = { field, value: match[2] };
      } else {
        addCandidate(field, match[2]);
      }
      continue;
    }

    // Only an immediately following unlabeled line may extend an address.
    if (pendingAddress) {
      const combined = pendingAddress.value + ' ' + line;
      if (isSafeOcrValue(combined)) pendingAddress.value = combined;
      else flushPendingAddress();
    }
  }
  flushPendingAddress();

  const suggestions = [];
  for (const field of form.fields) {
    const values = candidatesByField.get(field.id);
    if (!values || values.size !== 1) continue;
    const value = values.values().next().value;
    const error = validateField(field, value);
    suggestions.push({
      matched: true,
      fieldId: field.id,
      fieldLabel: field.label,
      fieldType: field.type,
      value,
      valid: !error,
      error,
      requiresConfirmation: true,
      source: 'ocr',
    });
  }
  return suggestions;
}

export function protectExistingOcrSuggestions(suggestions, existingValues = {}) {
  if (!Array.isArray(suggestions)) return [];
  return suggestions.map((suggestion) => {
    const existingValue = String(existingValues?.[suggestion.fieldId] ?? '').trim();
    if (!existingValue) {
      return { ...suggestion, existingValue: '', conflict: false, alreadyPresent: false };
    }
    const suggestedValue = String(suggestion.value ?? '').trim();
    const normalizeForCompare = (value) => (
      [FIELD_TYPES.NUMBER, FIELD_TYPES.PHONE].includes(suggestion.fieldType)
        ? normalizeSpokenDigits(value)
        : value
    );
    const alreadyPresent = normalizeForCompare(existingValue) === normalizeForCompare(suggestedValue);
    return {
      ...suggestion,
      existingValue,
      alreadyPresent,
      conflict: !alreadyPresent,
    };
  });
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
