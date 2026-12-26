// Shared scan result types. This file contains no camera or platform APIs.
export const SCAN_STATUS = Object.freeze({
  SELECTED: 'selected',
  PROCESSING: 'processing',
  REVIEW: 'review',
  FAILED: 'failed',
});

export function createScanDocument({ id, name, mimeType, size, uri }) {
  if (!id || !name || !mimeType || !uri) {
    throw new Error('A scan document needs an id, name, MIME type, and local URI.');
  }
  if (!Number.isFinite(size) || size < 0) {
    throw new Error('A valid file size is required.');
  }
  return {
    id: String(id),
    name: String(name),
    mimeType: String(mimeType),
    size,
    uri: String(uri),
    status: SCAN_STATUS.SELECTED,
    createdAt: new Date().toISOString(),
  };
}

export function createOcrResult({ text = '', pages = [], provider = 'unknown' }) {
  return {
    text: String(text),
    pages: Array.isArray(pages) ? pages : [],
    provider: String(provider),
    extractedAt: new Date().toISOString(),
    requiresReview: true,
  };
}

export function normalizeOcrLine(line, pageIndex = 0, lineIndex = 0) {
  if (typeof line === 'string') {
    return {
      text: line.trim(),
      pageIndex,
      lineIndex,
      confidence: null,
    };
  }
  return {
    text: String(line?.text ?? '').trim(),
    pageIndex: Number.isInteger(line?.pageIndex) ? line.pageIndex : pageIndex,
    lineIndex: Number.isInteger(line?.lineIndex) ? line.lineIndex : lineIndex,
    confidence: Number.isFinite(line?.confidence)
      ? Math.max(0, Math.min(1, line.confidence))
      : null,
  };
}
