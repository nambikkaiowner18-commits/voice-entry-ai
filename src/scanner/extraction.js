import { findFieldBySpokenLabel, validateField } from '../core/formEngine';
import { normalizeOcrLine } from './scanModel';

// Accepts explicit "Label: value" or "Label - value" lines only.
// Does not infer a field from free-form text or silently fill a form.
export function extractLabelValuePairs(ocrText) {
  return String(ocrText || '')
    .split(/\r?\n/)
    .map((rawLine, index) => {
      const line = rawLine.trim();
      const match = line.match(/^(.{1,80}?)\s*[:：-]\s*(.+)$/);
      if (!match) return null;
      return {
        label: match[1].trim(),
        value: match[2].trim(),
        lineIndex: index,
      };
    })
    .filter(Boolean);
}

export function mapOcrToForm(form, ocrResult) {
  const sourceLines = Array.isArray(ocrResult?.pages) && ocrResult.pages.length
    ? ocrResult.pages.flatMap((page, pageIndex) =>
        (Array.isArray(page.lines) ? page.lines : []).map((line, lineIndex) =>
          normalizeOcrLine(line, pageIndex, lineIndex)
        )
      )
    : String(ocrResult?.text || '').split(/\r?\n/).map((text, lineIndex) =>
        normalizeOcrLine(text, 0, lineIndex)
      );

  const suggestions = [];
  const needsReview = [];
  const unmapped = [];

  for (const source of sourceLines) {
    const pair = extractLabelValuePairs(source.text)[0];
    if (!pair) {
      if (source.text) unmapped.push({ text: source.text, reason: 'No clear label/value separator.' });
      continue;
    }

    const field = findFieldBySpokenLabel(form, pair.label);
    if (!field) {
      unmapped.push({ ...pair, reason: 'No exact field label or alias match.' });
      continue;
    }

    const validationError = validateField(field, pair.value);
    const suggestion = {
      fieldId: field.id,
      fieldLabel: field.label,
      value: pair.value,
      sourceText: source.text,
      confidence: source.confidence,
      valid: !validationError,
      validationError,
      requiresConfirmation: true,
      accepted: false,
    };
    suggestions.push(suggestion);

    if (!suggestion.valid || suggestion.confidence === null || suggestion.confidence < 0.85) {
      needsReview.push(suggestion);
    }
  }

  return {
    suggestions,
    needsReview,
    unmapped,
    requiresUserReview: true,
    canAutoSubmit: false,
  };
}

// Call only after the user explicitly accepts a suggestion in the review UI.
export function applyAcceptedSuggestions(currentValues = {}, suggestions = [], acceptedFieldIds = []) {
  const accepted = new Set(acceptedFieldIds);
  const nextValues = { ...currentValues };
  for (const item of suggestions) {
    if (accepted.has(item.fieldId) && item.valid) {
      nextValues[item.fieldId] = item.value;
    }
  }
  return nextValues;
}
