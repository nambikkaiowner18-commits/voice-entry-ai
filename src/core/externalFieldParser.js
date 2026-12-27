// Strip an explicit field-name prefix only when it matches the focused
// external field's hint. Plain spoken values remain unchanged.
export function parseFocusedFieldUtterance(fieldHint, utterance) {
  const text = String(utterance ?? '').trim();
  const hint = String(fieldHint ?? '').trim();
  if (!text || !hint) return text;

  const escapedHint = hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefix = new RegExp(
    '^\\s*(?:set\\s+)?' + escapedHint + '\\s*(?::|：|=|\\bis\\b|\\bto\\b)\\s*(.+)$',
    'i'
  );
  const match = text.match(prefix);
  return match?.[1]?.trim() || text;
}

export function validateFocusedFieldValue(inputKind, rawValue) {
  const raw = String(rawValue ?? '').trim();
  if (!raw) return { value: '', error: 'குரலில் மதிப்பு கிடைக்கவில்லை.' };

  if (inputKind === 'number') {
    const value = raw.replace(/[٠-٩۰-۹०-९૦-૯૦-૯০-৯০-৯০-৯০-৯০-৯০-๐-๙]/g, (digit) => {
      const code = digit.codePointAt(0);
      const starts = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50];
      const start = starts.find((base) => code >= base && code <= base + 9);
      return start === undefined ? digit : String(code - start);
    }).normalize('NFKC');
    return /^-?\\d+(?:\\.\\d+)?$/.test(value)
      ? { value, error: null }
      : { value, error: 'இந்த Field எண்ணை மட்டுமே ஏற்கிறது. எண்ணைத் தெளிவாக மீண்டும் சொல்லுங்கள்.' };
  }

  if (inputKind === 'email') {
    return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Email முகவரியைச் சொல்லுங்கள்.' };
  }

  if (inputKind === 'phone') {
    const value = raw.normalize('NFKC').replace(/[٠-٩۰-۹०-९૦-૯০-৯০-৯০-৯০-৯০-৯০-๐-๙]/g, (digit) => {
      const code = digit.codePointAt(0);
      const starts = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50];
      const start = starts.find((base) => code >= base && code <= base + 9);
      return start === undefined ? digit : String(code - start);
    });
    const digits = value.replace(/\\D/g, '').length;
    return /^\\+?[0-9\\s()-]{7,20}$/.test(value) && digits >= 7 && digits <= 15
      ? { value, error: null }
      : { value, error: 'சரியான தொலைபேசி எண்ணைச் சொல்லுங்கள் (7 முதல் 15 இலக்கங்கள்).' };
  }

  if (inputKind === 'url') {
    return /^(https?:\\/\\/)?[a-z0-9-]+(?:\\.[a-z0-9-]+)+(?:[/?#][^\\s]*)?$/i.test(raw)
      ? { value: raw, error: null }
      : { value: raw, error: 'சரியான Website முகவரியைச் சொல்லுங்கள்.' };
  }

  return { value: raw, error: null };
}
