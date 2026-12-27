import { FIELD_TYPES, normalizePhrase, normalizeSpokenDigits, validateField } from './formEngine';

// Find the exact original-text boundary after a normalized command prefix.
// This keeps Tamil/Hindi/Unicode text and punctuation from shifting the slice.
function findOriginalPrefixEnd(original, normalizedPrefix) {
  let end = 0;
  for (const character of original) {
    end += character.length;
    const current = normalizePhrase(original.slice(0, end));
    if (current === normalizedPrefix) return end;
    if (current.length > normalizedPrefix.length &&
        !normalizedPrefix.startsWith(current)) return -1;
  }
  return -1;
}

// Match only an explicit PDF field-name prefix. Never guess a target field.
export function parsePdfFormVoiceCommand(fields, utterance) {
  const original = String(utterance ?? '').trim();
  const normalized = normalizePhrase(original);
  if (!Array.isArray(fields) || !fields.length || !normalized) {
    return { matched: false, reason: 'PDF fields கண்டறிந்த பிறகு Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.' };
  }

  const candidates = fields
    .filter((field) => !field.readOnly && ['text', 'number', 'phone', 'checkbox', 'radio', 'combobox', 'listbox'].includes(field.type))
    .map((field) => {
      const label = String(field.name || '').replace(/[_.-]+/g, ' ').trim();
      return { field, label, normalizedLabel: normalizePhrase(label) };
    })
    .filter((item) => item.normalizedLabel)
    .sort((a, b) => b.normalizedLabel.length - a.normalizedLabel.length);

  // PDF files can contain repeated field names. Do not silently fill the first
  // matching field when the spoken command cannot distinguish between them.
  const matchingCandidates = candidates.filter((item) => {
    const patterns = [
      item.normalizedLabel,
      'set ' + item.normalizedLabel + ' to',
      item.normalizedLabel + ' is',
    ];
    return patterns.some((prefix) =>
      normalized === prefix || normalized.startsWith(prefix + ' '),
    );
  });
  const longestMatchLength = matchingCandidates.reduce(
    (longest, item) => Math.max(longest, item.normalizedLabel.length),
    0,
  );
  const mostSpecificMatches = matchingCandidates.filter(
    (item) => item.normalizedLabel.length === longestMatchLength,
  );
  if (new Set(mostSpecificMatches.map((item) => item.field)).size > 1) {
    return {
      matched: false,
      reason: 'PDF-ல் ஒரே பெயரில் ஒன்றுக்கு மேற்பட்ட Fields உள்ளன. சரியான Field-ஐத் தெளிவுபடுத்தவும்.',
    };
  }

  for (const item of candidates) {
    const patterns = [
      item.normalizedLabel,
      'set ' + item.normalizedLabel + ' to',
      item.normalizedLabel + ' is',
    ];

    for (const normalizedPrefix of patterns) {
      if (normalized !== normalizedPrefix && !normalized.startsWith(normalizedPrefix + ' ')) continue;

      const prefixEnd = findOriginalPrefixEnd(original, normalizedPrefix);
      if (prefixEnd < 0) continue;
      let value = original.slice(prefixEnd).replace(/^\s*[:=,-]?\s*/, '').trim();
      if (!value) continue;

      let error = null;
      if (['number', 'phone'].includes(item.field.type)) {
        value = normalizeSpokenDigits(value);
        const sharedField = {
          id: String(item.field.name),
          label: String(item.field.name),
          type: item.field.type === 'number' ? FIELD_TYPES.NUMBER : FIELD_TYPES.PHONE,
          required: false,
          options: [],
        };
        error = validateField(sharedField, value);
      }
      if (item.field.type === 'checkbox') {
        const word = normalizePhrase(value);
        if (['yes', 'true', 'on', 'checked', 'ஆம்', 'சரி'].includes(word)) value = 'true';
        else if (['no', 'false', 'off', 'unchecked', 'இல்லை'].includes(word)) value = 'false';
        else error = 'Checkbox மதிப்புக்கு Yes அல்லது No என்று சொல்லுங்கள்.';
      }
      if (['radio', 'combobox', 'listbox'].includes(item.field.type)) {
        const options = Array.isArray(item.field.options) ? item.field.options : [];
        if (!options.length) {
          error = 'இந்த Choice Field-ன் Options விவரம் கிடைக்கவில்லை. பாதுகாப்புக்காக மதிப்பை உறுதிப்படுத்த முடியாது.';
        } else {
          const selected = options.find((option) => normalizePhrase(option) === normalizePhrase(value));
          if (selected) {
            value = selected;
            const sharedField = {
              id: String(item.field.name),
              label: String(item.field.name),
              type: FIELD_TYPES.CHOICE,
              required: false,
              options,
            };
            error = validateField(sharedField, value);
          } else {
            error = 'இந்த Field-க்கு பட்டியலில் உள்ள Option-ஐ அப்படியே சொல்லுங்கள்.';
          }
        }
      }

      return {
        matched: true,
        fieldName: item.field.name,
        fieldType: item.field.type,
        value,
        valid: !error,
        error,
        requiresConfirmation: true,
      };
    }
  }

  return {
    matched: false,
    reason: 'PDF Field பெயரை முதலில் சொல்லி அதன் மதிப்பையும் சேர்த்துச் சொல்லுங்கள். உதா: Name is Arun.',
  };
}
