# Voice Entry AI

A cross-platform React Native app (Android + iOS) for voice-assisted data entry, paper-form scanning, document handling, and guided form automation.

## Product direction

Build one shared Expo / React Native codebase for Android and iOS. Prioritize free or free-tier services, disclose limits and possible charges before enabling paid services, and never promise that a third-party app can be controlled unless the platform permits it.

## Planned modules

1. **Account and security** — email/password sign-up and sign-in, password reset, session persistence, profile, and logout.
2. **Voice input** — multilingual speech recognition, editable transcript, language selection, number/name/address handling, and confirmation before submitting data.
3. **Form assistant** — understand form labels, ask for missing values, map answers to fields, validate required fields, and let the user review before entry.
4. **Paper scanner and OCR** — capture/import a document, crop and enhance it, extract printed or handwritten text where supported, show confidence/uncertain fields, and require review.
5. **Documents** — select and preview supported files; PDF and image handling; Word/Excel import/export where reliable libraries or services are available.
6. **Guided automation** — assist with supported websites and Android accessibility workflows only with user permission and clear confirmation. iOS restricts cross-app automation; provide share/import/manual hand-off alternatives where direct control is not allowed.
7. **Privacy and reliability** — least-privilege permissions, secure authentication, no secrets committed to Git, local-first handling where possible, error states, and tests.

## Current implementation status

- Expo / React Native starter project exists.
- Initial home screen and speech-recognition UI are present.
- Email/password, create-account, password-reset, and logout screens/helpers have been added.
- **Authentication is not live yet:** a Firebase project and its public app configuration must be supplied through environment variables before sign-up/sign-in can work.
- Voice recognition and native permissions require a compatible development build; the current code has not yet been tested on physical devices.
- Scanner, OCR, document conversion, and cross-app automation are planned, not implemented.

## Firebase setup (required before enabling real login)

1. Create a Firebase project and register an Android app and an iOS app.
2. In Firebase Authentication, enable **Email/Password**.
3. Add the Firebase web app configuration values as Expo environment variables:
   - `EXPO_PUBLIC_FIREBASE_API_KEY`
   - `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
   - `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `EXPO_PUBLIC_FIREBASE_APP_ID`
4. Do not commit service-account JSON, private keys, passwords, or user credentials. The Firebase client config is intended for client apps, but protect data with Firebase Security Rules and appropriate authentication controls.
5. Configure authorized domains and password-reset email settings in Firebase before production use.

## Development principles

- Plan compatible dependencies together and pin versions.
- Avoid repeated device testing during feature construction; perform static/configuration checks during development and a consolidated Android/iOS test pass at the end.
- Do not claim a feature is complete until its implementation and required platform setup are verified.
- Check current free-tier quotas, build limits, and store fees before relying on a service.
- Keep user confirmation in the loop before submitting forms, uploading files, or taking actions in another app.

## Current tech

- Expo SDK 54
- React Native 0.81
- React 19
- Firebase Authentication client SDK (configuration required)
- expo-speech-recognition (native development build required)
