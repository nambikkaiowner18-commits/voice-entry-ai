# Shared app core

These modules contain platform-independent logic so the app can reuse the same rules across voice entry, manual forms, OCR, and document import.

- `formEngine.js`: form schema, exact label/alias matching, validation, and review-required suggestions.
- `filePolicy.js`: supported MIME groups and basic client-side file checks.

## Safety rules

- Do not silently write a guessed value into a field.
- Do not submit forms or upload files without the user's confirmation.
- Treat OCR and speech output as untrusted input; validate and let the user review it.
- Client-side file checks are not security controls. Any future server upload must validate content, size, permissions, and access rules on the server too.
