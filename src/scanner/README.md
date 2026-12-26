# Scanner and OCR foundation

This milestone adds platform-independent data handling for a future camera/document scanner.

## Included
- A normalized scan document and OCR result model.
- An OCR adapter interface that can later wrap a compatible on-device or cloud OCR engine.
- Conservative extraction of explicit `Label: Value` / `Label - Value` lines.
- Exact label/alias matching through the shared form engine.
- Validation and explicit user acceptance before suggested values are applied.

## Not implemented yet
- Camera capture, gallery/file picker, PDF page rendering, image cleanup, or a real OCR engine.
- Handwriting recognition.
- A scanner screen or app navigation integration.

The default adapter deliberately reports that OCR is not configured. No paid OCR service, network upload, or automatic form submission is enabled by this foundation.

## Safety rules
- Never treat OCR output as verified personal data.
- Low-confidence, invalid, and unmatched values must be reviewed.
- Do not auto-submit a form or upload a file.
- A future cloud OCR provider must disclose when document images leave the device and obtain user consent first.
- File-size and MIME checks in the app are convenience checks, not server-side security controls.
