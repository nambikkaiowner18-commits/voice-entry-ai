import { normalizePhrase, normalizeSpokenDigits, normalizeSpokenNumberWords, validateField } from './formEngine.js';

const LABELS = [
  {
    fieldId: 'fullName',
    labels: ['பெயர்', 'முழு பெயர்', 'name', 'full name', 'your name', 'नाम', 'पूरा नाम'],
  },
  {
    fieldId: 'phone',
    labels: ['மொபைல்', 'தொலைபேசி எண்', 'phone', 'mobile', 'phone number', 'contact number', 'मोबाइल', 'मोबाइल नंबर', 'फोन', 'फोन नंबर'],
  },
  {
    fieldId: 'email',
    labels: ['மின்னஞ்சல்', 'இமெயில்', 'email', 'email address', 'ईमेल', 'ईमेल पता'],
  },
  {
    fieldId: 'age',
    labels: ['வயது', 'age', 'उम्र', 'आयु'],
  },
  {
    fieldId: 'address',
    labels: ['முகவரி', 'address', 'வீட்டு முகவரி', 'house address', 'पता', 'घर का पता'],
  },
];

// Find the original-string boundary for a normalized label. This avoids slicing
// by the label's raw length when case-folding or Unicode normalization changes it.
function findOriginalPrefixEnd(original, normalizedLabel) {
  let end = 0;
  for (const character of original) {
    end += character.length;
    const normalizedPrefix = normalizePhrase(original.slice(0, end));
    if (normalizedPrefix === normalizedLabel) return end;
    if (normalizedPrefix.length > normalizedLabel.length &&
        !normalizedLabel.startsWith(normalizedPrefix)) return -1;
  }
  return -1;
}

// Only explicit field-label prefixes are accepted; no fuzzy field guessing.
export function parseVoiceFieldCommand(form, utterance) {
  const original = String(utterance ?? '').trim();
  const normalized = normalizePhrase(original);
  if (!form || !Array.isArray(form.fields)) {
    return { matched: false, reason: 'சரியான Form விவரம் கிடைக்கவில்லை.' };
  }

  // Support both the built-in Tamil/English/Hindi labels and labels/aliases
  // defined by each form, so custom forms do not need hard-coded parser entries.
  const candidates = [
    ...LABELS
      .filter((item) => form.fields.some((field) => field.id === item.fieldId))
      .flatMap((item) => item.labels.map((label) => ({
        fieldId: item.fieldId,
        label: normalizePhrase(label),
      }))),
    ...form.fields.flatMap((field) =>
      [field.label, ...(Array.isArray(field.aliases) ? field.aliases : [])]
        .map((label) => ({ fieldId: field.id, label: normalizePhrase(label) })),
    ),
  ]
    .filter((item) => item.label)
    .sort((a, b) => b.label.length - a.label.length);

  const match = candidates.find((item) =>
    normalized === item.label || normalized.startsWith(item.label + ' '),
  );
  if (!match) {
    return { matched: false, reason: 'Field பெயருடன் சொல்லுங்கள். உதா: பெயர் அருண் / Name Arun / नाम अरुण.' };
  }

  const sameLabelMatches = candidates.filter((item) =>
    item.label === match.label && (normalized === item.label || normalized.startsWith(item.label + ' ')),
  );
  if (new Set(sameLabelMatches.map((item) => item.fieldId)).size > 1) {
    return { matched: false, reason: 'ஒரே பெயரில் ஒன்றுக்கு மேற்பட்ட Fields உள்ளன. சரியான Field-ஐத் தேர்ந்தெடுக்கவும்.' };
  }

  const field = form.fields.find((item) => item.id === match.fieldId);
  const prefixEnd = findOriginalPrefixEnd(original, match.label);
  if (prefixEnd < 0) {
    return { matched: false, reason: 'Field பெயருக்குப் பிறகு அதன் மதிப்பையும் சொல்லுங்கள்.' };
  }
  const rawValue = original.slice(prefixEnd).replace(/^\s*[:,-]?\s*/, '').trim();
  const value = field && ['number', 'phone'].includes(field.type)
    ? normalizeSpokenDigits(normalizeSpokenNumberWords(rawValue))
    : rawValue;
  if (!value || !field) {
    return { matched: false, reason: 'Field பெயருக்குப் பிறகு அதன் மதிப்பையும் சொல்லுங்கள்.' };
  }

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
