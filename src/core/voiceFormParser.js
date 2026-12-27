import { normalizePhrase } from './formEngine';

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

// Only explicit field-label prefixes are accepted; no fuzzy field guessing.
export function parseVoiceFieldCommand(form, utterance) {
  const original = String(utterance ?? '').trim();
  const normalized = normalizePhrase(original);
  const candidates = LABELS.flatMap((item) => item.labels.map((label) => ({
    fieldId: item.fieldId,
    originalLabel: label,
    label: normalizePhrase(label),
  }))).sort((a, b) => b.label.length - a.label.length);

  const match = candidates.find((item) =>
    normalized === item.label || normalized.startsWith(item.label + ' '),
  );
  if (!match) {
    return { matched: false, reason: 'Field பெயருடன் சொல்லுங்கள். உதா: பெயர் அருண் / Name Arun / नाम अरुण.' };
  }

  const field = form.fields.find((item) => item.id === match.fieldId);
  const value = original.slice(match.originalLabel.length).replace(/^\\s*[:,-]?\\s*/, '').trim();
  if (!value || !field) {
    return { matched: false, reason: 'Field பெயருக்குப் பிறகு அதன் மதிப்பையும் சொல்லுங்கள்.' };
  }

  return {
    matched: true,
    fieldId: field.id,
    fieldLabel: field.label,
    value,
    requiresConfirmation: true,
  };
}
