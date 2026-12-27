export const PDF_OCR_MAX_PAGES = 30;
export const PDF_OCR_MAX_CHARS = 30000;

export function buildPdfOcrSummary(pageResults, totalPages, maxPages = PDF_OCR_MAX_PAGES, maxChars = PDF_OCR_MAX_CHARS) {
  const safeTotalPages = Number.isFinite(totalPages) ? Math.max(0, Math.floor(totalPages)) : 0;
  const safeMaxPages = Number.isFinite(maxPages) ? Math.max(0, Math.floor(maxPages)) : PDF_OCR_MAX_PAGES;
  const safeMaxChars = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : PDF_OCR_MAX_CHARS;
  const pagesToRead = Math.min(safeTotalPages, safeMaxPages);
  const results = Array.isArray(pageResults) ? pageResults.slice(0, pagesToRead) : [];
  const failedPageNumbers = [];
  const emptyPageNumbers = [];
  const pageTexts = [];
  const seenPages = new Set();
  let fullTextLength = 0;
  let truncated = false;

  for (const result of results) {
    if (!result || typeof result !== 'object') continue;
    const pageNumber = Number.isInteger(result.pageNumber) ? result.pageNumber : null;
    if (!pageNumber || pageNumber < 1 || pageNumber > pagesToRead || seenPages.has(pageNumber)) continue;
    seenPages.add(pageNumber);
    if (result.error) {
      failedPageNumbers.push(pageNumber);
      continue;
    }
    const pageText = typeof result.text === 'string' ? result.text.trim() : '';
    if (!pageText) {
      emptyPageNumbers.push(pageNumber);
      continue;
    }

    const section = 'PAGE ' + pageNumber + '\n' + pageText;
    const separator = pageTexts.length ? '\n\n' : '';
    const remaining = Math.max(0, safeMaxChars - fullTextLength);
    const candidate = separator + section;
    if (candidate.length > remaining) truncated = true;
    if (remaining > 0) pageTexts.push(candidate.slice(0, remaining));
    fullTextLength += candidate.length;
  }

  return {
    text: pageTexts.join(''),
    totalPages: safeTotalPages,
    pagesToRead,
    failedPageNumbers: [...new Set(failedPageNumbers)].sort((a, b) => a - b),
    emptyPageNumbers: [...new Set(emptyPageNumbers)].sort((a, b) => a - b),
    truncated,
    hasText: pageTexts.length > 0,
  };
}
