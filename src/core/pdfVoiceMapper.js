import { normalizePhrase } from './formEngine';

// Match only an explicit PDF field-name prefix. Never guess a target field.
export function parsePdfFormVoiceCommand(fields, utterance) {
  const original = String(utterance ?? '').trim();
  const normalized = normalizePhrase(original);
  if (!Array.isArray(fields) || !fields.length || !normalized) {
    return { matched: false, reason: 'PDF fields கண்டறிந்த பிறகு Field பெயருடன் மதிப்பையும் சொல்லுங்கள்.' };
  }

  const candidates = fields
    .filter((field) => !field.readOnly && ['text', 'checkbox', 'radio', 'combobox', 'listbox'].includes(field.type))
    .map((field) => {
      const label = String(field.name || '').replace(/[_.-]+/g, ' ').trim();
      return { field, label, normalizedLabel: normalizePhrase(label) };
    })
    .filter((item) => item.normalizedLabel)
    .sort((a, b) => b.normalizedLabel.length - a.normalizedLabel.length);

  for (const item of candidates) {
    const patterns = [
      { prefix: item.normalizedLabel, originalPrefix: item.label },
      { prefix: 'set ' + item.normalizedLabel + ' to ', originalPrefix: 'set ' + item.label + ' to ' },
      { prefix: item.normalizedLabel + ' is ', originalPrefix: item.label + ' is ' },
    ];
    for (const pattern of patterns) {
      if (normalized !== pattern.prefix && !normalized.startsWith(pattern.prefix + ' ')) continue;
      let value = original.slice(pattern.originalPrefix.length).replace(/^\\s*[:=,-]?\\s*/, '').trim();
      if (pattern.prefix.startsWith('set ')) {
        value = original.slice(pattern.originalPrefix.length).trim();
      } else if (normalizePhrase(value).startsWith('is ')) {
        value = value.slice(3).trim();
      }
      if (!value) continue;
      if (item.field.type === 'checkbox') {
        const word = normalizePhrase(value);
        if (['yes', 'true', 'on', 'checked', 'ஆம்', 'சரி'].includes(word)) value = 'true';
        else if (['no', 'false', 'off', 'unchecked', 'இல்லை'].includes(word)) value = 'false';
      }
      return {
        matched: true,
        fieldName: item.field.name,
        fieldType: item.field.type,
        value,
        requiresConfirmation: true,
      };
    }
  }

  return {
    matched: false,
    reason: 'PDF Field பெயரை முதலில் சொல்லி அதன் மதிப்பையும் சேர்த்துச் சொல்லுங்கள். உதா: Name is Arun.',
  };
}
