import { normalizeSpokenDigits, normalizeSpokenNumberWords } from './formEngine.js';

// Strip an explicit field-name prefix only when it matches the focused
// external field's hint. Plain spoken values remain unchanged.
export function parseFocusedFieldUtterance(fieldHint, utterance) {
  const text = String(utterance ?? '').trim();
  const hint = String(fieldHint ?? '').trim();
  if (!text || !hint) return text;

  const escapedHint = hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefix = new RegExp(
    '^\\s*(?:set\\s+)?' + escapedHint + '(?:\\s*(?::|：|=|\\bis\\b|\\bto\\b)\\s*|\\s+)(.+)$',
    'i'
  );
  const match = text.match(prefix);
  return match?.[1]?.trim() || text;
}

export function validateFocusedFieldValue(inputKind, rawValue) {
  const raw = String(rawValue ?? '').trim();
  if (!raw) return { value: '', error: 'குரலில் மதிப்பு கிடைக்கவில்லை.' };

  if (inputKind === 'number') {
    const value = normalizeSpokenDigits(normalizeSpokenNumberWords(raw));
    return /^-?\d+(?:\.\d+)?$/.test(value)
      ? { value, error: null }
      : { value, error: 'இந்த Field எண்ணை மட்டுமே ஏற்கிறது. எண்ணைத் தெளிவாக மீண்டும் சொல்லுங்கள்.' };
  }

  if (inputKind === 'email') {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Email முகவரியைச் சொல்லுங்கள்.' };
  }

  if (inputKind === 'phone') {
    const value = normalizeSpokenDigits(normalizeSpokenNumberWords(raw));
    const digits = value.replace(/\D/g, '').length;
    return /^\+?[0-9\s()-]{7,20}$/.test(value) && digits >= 7 && digits <= 15
      ? { value, error: null }
      : { value, error: 'சரியான தொலைபேசி எண்ணைச் சொல்லுங்கள் (7 முதல் 15 இலக்கங்கள்).' };
  }

  if (inputKind === 'url') {
    return /^(https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][^\s]*)?$/i.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Website முகவரியைச் சொல்லுங்கள்.' };
  }

  return { value: raw, error: null };
}
,
    'i'
  );
  const match = text.match(prefix);
  return match?.[1]?.trim() || text;
}

export function validateFocusedFieldValue(inputKind, rawValue) {
  const raw = String(rawValue ?? '').trim();
  if (!raw) return { value: '', error: 'குரலில் மதிப்பு கிடைக்கவில்லை.' };

  if (inputKind === 'number') {
    const value = normalizeSpokenDigits(normalizeSpokenNumberWords(raw));
    return /^-?\d+(?:\.\d+)?$/.test(value)
      ? { value, error: null }
      : { value, error: 'இந்த Field எண்ணை மட்டுமே ஏற்கிறது. எண்ணைத் தெளிவாக மீண்டும் சொல்லுங்கள்.' };
  }

  if (inputKind === 'email') {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Email முகவரியைச் சொல்லுங்கள்.' };
  }

  if (inputKind === 'phone') {
    const value = normalizeSpokenDigits(normalizeSpokenNumberWords(raw));
    const digits = value.replace(/\D/g, '').length;
    return /^\+?[0-9\s()-]{7,20}$/.test(value) && digits >= 7 && digits <= 15
      ? { value, error: null }
      : { value, error: 'சரியான தொலைபேசி எண்ணைச் சொல்லுங்கள் (7 முதல் 15 இலக்கங்கள்).' };
  }

  if (inputKind === 'url') {
    return /^(https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][^\s]*)?$/i.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Website முகவரியைச் சொல்லுங்கள்.' };
  }

  return { value: raw, error: null };
}
