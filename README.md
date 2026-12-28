# Voice Entry AI

A cross-platform Expo / React Native app for voice-assisted data entry, paper-form scanning, document handling, and guided form assistance.

## Current implementation

- Premium dark-indigo and violet home dashboard with clear feature cards, prominent continuous voice control, language selection, and live transcript status.

- Expo SDK 54 / React Native 0.81 starter.
- Tamil, English, and Hindi speech-recognition UI.
- Supabase email/password sign-up and sign-in integration.
- Password reset and logout integration.
- PDF bookmarks and notes stored locally on the device are namespaced by the signed-in Supabase user ID and a fingerprint of the selected PDF, so accounts and different PDFs on the same device do not share those annotations. This is local-device separation, not cloud backup or server-side RLS.
- When the signed-in account changes or logs out, transient personal content in the current session (form values, OCR/document previews, pending cross-app text, PDF password/signature inputs, and in-memory annotations) is cleared; account-keyed PDF notes and bookmarks remain stored separately on the device.
- Persistent Supabase auth session using React Native AsyncStorage, with automatic token refresh paused in the background and resumed when the app becomes active.
- Shared form validation and safe file-policy helpers in `src/core/`; the document picker accepts supported PDF, DOC/DOCX, XLS/XLSX, CSV, and TXT MIME types, applies a 20 MB client-side size limit when the picker provides size metadata, and PDF merge selection is restricted to PDF files. These client-side checks are convenience safeguards, not server-side security validation.
- Number and phone voice values can normalize digit-by-digit spoken words in English, Tamil, and Hindi (for example, `nine eight...`, `ஒன்பது எட்டு...`, or `नौ आठ...`) as well as supported Unicode numeral glyphs. This is deliberately not a full spoken-number grammar: compound phrases such as `twenty eight` are not converted automatically and must be rephrased as individual digits or typed/reviewed.
- Camera capture and gallery image import for the scanner.
- TXT/CSV reading plus Word DOCX, Excel XLSX/XLS, and PDF text extraction previews, editable locally. PDF files also have an in-app viewer with swipe navigation, page controls, and zoom, plus selected-page extraction with automatic remaining-page split into a second PDF, selected-page rotation and deletion, page reordering, iOS-only password-protected PDF saving, two-file PDF merging, and on-device PDF compression to the device Downloads/app Documents folder. Compression offers light, balanced, and maximum levels; the original is kept unchanged. The compression engine may rasterize pages, so compressed text may no longer be selectable/searchable. Image-only/scanned PDFs have on-device page-by-page OCR for up to 30 pages per run. If an individual page fails, other readable pages are retained and the preview reports failed and empty page numbers separately; the editable preview is capped at 30,000 characters.
- Reviewed document text can be shared as plain text or exported as a `.txt` file through the device share sheet. The TXT export contains the current editable preview only (including any preview limits), not the complete original source when a document was truncated.
- On-device ML Kit printed-text OCR for images lets users select the supported Latin, Devanagari, Chinese, Japanese, or Korean script model; Tamil is explicitly marked unsupported by the current image OCR wrapper instead of silently using another model. On-device PDF page OCR uses PDFium/ML Kit on Android and PDFKit/Vision on iOS; OCR output is editable and must be reviewed. The Form Assistant can suggest values from clearly labelled OCR or document-text lines (for example, `Name: Arun` or `Age: 28`) when labels match exactly; each suggestion is reviewed and confirmed individually. Existing non-empty form values are compared before OCR suggestions are queued: identical values are skipped, different values are shown as conflicts and cannot be confirmed over the existing entry, and the user can keep the existing value or edit the field manually. A final guard checks the current value again at confirmation time. If multiple different readings point to the same field, that field is omitted for manual entry rather than selecting one reading. Unmatched/ambiguous labels are left untouched. Clearly delimited pipe- or tab-separated tables can also be mapped when at least two exact, unique form-field headers are present and each data row has the same number of cells; ambiguous or malformed rows are not guessed. A single OCR line containing multiple exact labelled pairs (for example, `Name: Arun Age: 28`) can be split into separate suggestions only when at least two known labels are detected; duplicate/conflicting readings remain omitted. Inline labels are matched case-insensitively and with Unicode NFKC compatibility normalization when source offsets remain safe; otherwise the parser falls back to conservative single-label matching. If a value segment contains another label-like `:`/`=` marker that does not match a known field, that segment is rejected rather than absorbing an unknown field. Address values may include immediate unlabeled continuation lines up to 250 characters. For fields explicitly labelled as an address (including supported Tamil/Hindi address labels), immediately following unlabeled lines are conservatively joined into the same address value until another labelled line or table row appears; the combined value remains subject to the 250-character limit and individual confirmation.

## Core unit tests

- Run `npm run test:core` to execute platform-independent OCR/form-mapping tests with Node.js. GitHub Actions automatically runs the core test workflow on pushes to `main` and pull requests, and it can also be started manually. It does not generate an Android APK.

## Android accessibility foundation

- An Expo config plugin registers an Android AccessibilityService and generates its service XML during prebuild.
- The service requests permission-gated access to accessibility events and the active window. It does not read, store, or transmit typed field contents. When queried, it can return limited metadata (placeholder hint, resource view ID, widget class, input type category, app package, and window ID) captured for the most recently focused editable, visible, enabled, non-password field; it never returns the field's current value. Field metadata expires after 60 seconds. System window-state events (including soft-keyboard surfaces) do not discard the snapshot; a new external field-focus event replaces or invalidates it.
- Users must explicitly enable the service in Android Settings → Accessibility. The service is Android-only; iOS does not allow equivalent unrestricted cross-app automation.
- An Android-only local Expo native module exposes permission and live-service status, opens Android Accessibility Settings, can return the safe focused-field metadata described above, and provides a guarded API to insert text into the currently focused editable field. Insertion rejects password fields and requires an explicit caller action.
- The All Apps Assistant connects focused-field metadata to a conservative voice parser and format checks for number, email, phone, and URL fields. It previews the spoken value and requires the user to confirm before opening Android Recents; the app and native service both re-check the expected app package, window ID, and stable view ID before queuing insertion, and insertion is attempted only if that same target is focused again. A confirmed value is cleared automatically after 15 seconds if it is not inserted. It never submits the external form. Apps that do not expose a stable view ID, do not support `ACTION_SET_TEXT`, or restrict accessibility may not be fillable; compatibility and end-to-end testing remain pending.
- Android may stop speech recognition when Voice Entry AI moves to the background. Current workflow: select a field in the external app, return to Voice Entry AI and check the field, speak while Voice Entry AI is open, review and confirm, then choose the same app in Recents. This is not guaranteed hands-free, background, or universal cross-app control.
- Re-run Expo prebuild and create a fresh Android development build after pulling these changes. Expo Go cannot load this native service.

## Supabase configuration

The app reads these Expo public environment variables:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

For safety, the app only initializes Supabase when the URL matches the previously confirmed Voice Entry AI project ref `ofzzzzyzcwlycofdesnl`. Any other project URL is rejected in the client; the separate Nambikkai project is not used. This code-side guard does not apply the database migration or modify any hosted project.

For local development, copy `.env.example` to `.env` and fill in the Project URL and **Publishable key** from Supabase Project Settings → API Keys. The repository ignores `.env`; do not commit it.

A publishable key is designed for client-side use. **Never** put a Supabase Secret key or legacy `service_role` key in this app or in an `EXPO_PUBLIC_*` variable. Protect future user data with Row Level Security (RLS).

Email/password auth uses Supabase Auth. Depending on the project's Email confirmation setting, new users may need to open a confirmation email before signing in. Configure the email provider and redirect/URL settings in Supabase before production use.

### Profile table and Row Level Security

- The account screen reads and updates only the signed-in user's row in `public.profiles`.
- Sign-up optionally collects a display name and sends it as Supabase Auth user metadata; the database trigger copies that value into the new user's own profile row (the user can edit it later).
- Apply `supabase/migrations/20261227000100_create_profiles_rls.sql` in the Supabase Dashboard → SQL Editor before using cloud profile save. The migration creates the profile table, adds an auth-user creation trigger, backfills existing accounts, and enables owner-only SELECT/UPDATE policies.
- The app uses the current authenticated user ID for profile operations; RLS independently enforces `auth.uid() = id`. Anonymous/public table access is revoked, and authenticated clients receive only SELECT and display_name UPDATE privileges. Profile rows are created by the database trigger/backfill; the app does not need direct INSERT permission. No service-role key is used in the app.
- The migration is committed in this repository; committing it does **not** apply it to the hosted Supabase project. Verify the SQL Editor reports success before testing profile save.

## Planned milestones

1. Account and security — Supabase auth, session persistence, profile, and logout.
2. Voice input — multilingual speech recognition, editable transcript, accurate number/name/address handling, and confirmation.
3. Form assistant — map spoken answers to fields, ask for missing values, validate, and require review before entry.
4. Paper scanner and OCR — camera/gallery capture and printed-text OCR prototype are implemented; handwriting OCR, guaranteed Tamil OCR, and confidence scoring remain pending.
5. Documents — TXT/CSV, Word DOCX, Excel workbook, digital PDF text extraction, and scanned-PDF page OCR are integrated; broader document conversion remains pending; the current reviewed preview can be exported as TXT through the native share sheet.
6. Guided automation — Android AccessibilityService, safe focused-field metadata, voice-to-field parsing, format checks, explicit preview/confirmation, and guarded focused-field text insertion are connected in source. Per-app compatibility, background microphone limitations, and end-to-end testing remain pending. Use only with explicit permission; iOS uses share/import/manual hand-off where direct automation is restricted.
7. Privacy and reliability — least-privilege permissions, RLS, tests, and clear error states.

## Status and limitations

- Supabase client code is integrated, but live authentication is **not yet verified**. Environment values still need to be configured and a consolidated device test is pending.
- Speech recognition, ML Kit OCR, PDF text extraction, and the Android AccessibilityService use native modules and require a compatible development build; physical-device testing is pending.
- Scanner capture, image selection, document selection, in-app PDF preview/navigation, selected-page extraction and remaining-page split, selected-page rotation and deletion, two-file PDF merging, on-device PDF compression, on-device image OCR, and scanned-PDF OCR are integrated in source; native build and device verification are pending.
- OCR is on-device and does not upload PDF pages to a server. Handwriting and Tamil-script recognition are not guaranteed; OCR text must be reviewed before use. Scanned-PDF OCR is limited to the first 30 pages per run and 30,000 preview characters.
- TXT/CSV, DOCX, and Excel workbook content can be read locally and edited in a preview. TXT files are available in the document picker; spreadsheet preview is limited to 100 rows per sheet and large text previews are capped at 30,000 characters. PDF viewing, selected-page PDF export, page rotation, deletion and reordering, iOS-only password-protected PDF saving, PDF merging, PDF compression, digital PDF text extraction, and scanned-PDF page OCR are integrated through native modules and require a new development build; scanned-PDF OCR is capped at 30 pages per run. Document conversion to formats other than the reviewed-preview TXT export is not yet implemented. TXT export uses the current editable preview, so preview truncation limits also apply to the exported file.
- Client-side validation is not a security boundary. Validate files and enforce access controls on the server.
- iOS restricts unrestricted automation of other apps; provide user-guided alternatives.
- Avoid repeated device tests and workflow runs during implementation; complete source/configuration work first, then perform one consolidated validation and Android device test pass near the end.
- Home dashboard visual refresh is committed; a full visual consistency pass across auth, form, and scanner screens remains outstanding and should be included before the final APK build.

## Tech

- Expo SDK 54
- React 19.1
- React Native 0.81.5
- Supabase JS client
- React Native AsyncStorage
- react-native-pdf-jsi with on-device OCR enabled
- expo-speech-recognition


- PDF page reordering is available through the native document editor. Password-protected PDF saving is iOS-only in the current `react-native-pdf-jsi` implementation; Android displays an explicit unsupported notice and disables the control. Passwords are never sent to a server.


- PDF watermark text and page numbering can be added to every page using native PDF free-text annotations. The output is a separate PDF; the original remains unchanged. These are PDF annotations, not flattened page artwork, so visibility and printing can vary by PDF reader.


- PDF text search scans searchable PDF text and shows page-linked matches. Image-only/scanned PDFs may not return search results until OCR text is available. Users can save named page bookmarks locally on the device; saved bookmarks are keyed by the signed-in account and a fingerprint of the selected PDF. Existing PDF document outlines/bookmarks are displayed when present. Creating embedded PDF outline entries is not supported by the current native library API.

- PDF Highlight: searchable text matches can be added as highlight annotations to a separate output PDF (up to 100 matches per action); the original stays unchanged. PDF Notes: up to 200 page-linked notes are stored locally in app storage and are not embedded into the PDF. Highlight/annotation appearance may vary by PDF reader.

- PDF Form Fill: users can add one labelled text value to the current PDF page as an annotation and save a separate copy. Typed Signature: a typed name can be added as a visible signature annotation. This is not a certificate-based cryptographic signature or a guarantee of legal e-signature validity. The original PDF is unchanged; placement and appearance may vary by PDF reader.

- PDF Multi-field Fill: add up to 12 labelled values to the currently viewed page, with optional typed signature, then save a separate PDF. Fields are placed in a simple stacked layout; existing fillable form boxes are not auto-detected and field placement is not interactive. Review the output before using it. Typed signatures are visual annotations only, not cryptographic signatures. Original PDF remains unchanged.

- PDF Form Auto-Detection & Mapping: detect existing AcroForm fields using `getFormFields()`, show field name/type/page/current value, allow review and editing supported text, checkbox, radio, combo and list fields, then apply with `setFormFieldValues()` and save a separate PDF. Read-only, signature and unsupported widget types are displayed but not edited. PDFs without interactive form widgets (including many scanned/image PDFs) will report no fields; OCR or the separate annotation-based fill tool is needed instead. Original PDF remains unchanged.

- Voice-to-PDF Field Entry: while the PDF scanner screen is open and detected form fields are loaded, continuous Voice Mode can accept explicit field-name commands such as `Name is Arun`, `Phone 9876543210`, or `set Email to person@example.com`. Matching is based on exact field-name prefixes (not fuzzy guessing). Each recognized value is shown for confirmation before it updates the field; the user must still review all fields and press Save to write a new PDF. Checkbox voice values support yes/no and true/false phrases. PDF number, phone, and choice values reuse the same shared form-validation rules as OCR/Form Assistant suggestions, including multilingual digit normalization and canonical option matching. Speech accuracy and language availability depend on the device speech provider; no automatic submission occurs.


- The Android accessibility service and native bridge are connected in source to the All Apps Assistant preview-and-confirm workflow. The app checks that the focused field snapshot is still the same before voice capture and before requesting insertion. No native build or device verification has been run.
