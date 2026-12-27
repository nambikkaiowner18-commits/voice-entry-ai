# Scanner and OCR implementation notes

The app's active scanner workflow is integrated in the main application (App.js) and shared helpers under src/core/. It includes camera/gallery image selection, on-device printed-text OCR for the scripts supported by the installed ML Kit wrapper, scanned-PDF page OCR, editable extraction previews, and a review-before-apply form suggestion flow.

## Important capability boundaries

- Image OCR currently supports the script models exposed by the installed wrapper: Latin, Devanagari, Chinese, Japanese, and Korean. Tamil image OCR is explicitly unsupported by this wrapper.
- Scanned-PDF OCR is on-device and limited to 30 pages per run; the editable preview is capped at 30,000 characters.
- OCR output is untrusted. Suggestions require individual user confirmation, and conflicting or ambiguous readings are not guessed.
- Handwriting recognition and OCR confidence guarantees are not provided.
- No cloud OCR provider or document-image upload is configured.

## Legacy platform-independent helpers

The files in this folder (scanModel.js, ocrAdapter.js, and extraction.js) are an earlier provider-neutral prototype. They are not the active camera/OCR integration and their default adapter intentionally reports that no provider is configured. The app's current OCR integration uses the scanner/document functions in App.js and shared parsing/validation in src/core/.

## Safety

- Review OCR text before using it.
- Do not auto-submit external forms or upload files.
- Any future cloud OCR provider must disclose when document images leave the device and obtain user consent.
- Client-side MIME and size checks are convenience safeguards, not server-side security controls.
