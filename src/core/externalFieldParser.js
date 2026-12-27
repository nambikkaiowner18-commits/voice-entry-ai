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
