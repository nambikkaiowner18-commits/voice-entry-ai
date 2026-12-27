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

  for (const result of results) {
    const pageNumber = Number.isInteger(result?.pageNumber) ? result.pageNumber : null;
    if (!pageNumber || pageNumber < 1 || pageNumber > pagesToRead) continue;
    if (result.error) {
      failedPageNumbers.push(pageNumber);
      continue;
    }
    const pageText = String(result.text || '').trim();
    if (!pageText) {
      emptyPageNumbers.push(pageNumber);
      continue;
    }
    pageTexts.push('PAGE ' + pageNumber + '\n' + pageText);
  }

  const fullText = pageTexts.join('\n\n');
  return {
    text: fullText.slice(0, safeMaxChars),
    totalPages: safeTotalPages,
    pagesToRead,
    failedPageNumbers: [...new Set(failedPageNumbers)].sort((a, b) => a - b),
    emptyPageNumbers: [...new Set(emptyPageNumbers)].sort((a, b) => a - b),
    truncated: fullText.length > safeMaxChars,
    hasText: fullText.length > 0,
  };
}
