// OCR provider boundary. A real camera/OCR SDK can be connected here later.
// No paid provider or network upload is enabled by this adapter.
export class OcrNotConfiguredError extends Error {
  constructor() {
    super('OCR engine is not configured yet. Select a compatible OCR provider before scanning.');
    this.name = 'OcrNotConfiguredError';
  }
}

export function createOcrAdapter(provider) {
  if (!provider || typeof provider.recognize !== 'function') {
    return {
      name: 'not-configured',
      isAvailable: false,
      async recognize() {
        throw new OcrNotConfiguredError();
      },
    };
  }

  return {
    name: String(provider.name || 'custom-ocr'),
    isAvailable: true,
    async recognize(document, options = {}) {
      if (!document?.uri) throw new Error('A selected document is required.');
      const result = await provider.recognize(document, options);
      if (!result || typeof result.text !== 'string') {
        throw new Error('OCR provider returned an invalid result.');
      }
      return {
        text: result.text,
        pages: Array.isArray(result.pages) ? result.pages : [],
        provider: String(provider.name || 'custom-ocr'),
        requiresReview: true,
      };
    },
  };
}
