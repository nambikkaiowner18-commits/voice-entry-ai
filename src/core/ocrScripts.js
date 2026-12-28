// Script identifiers supported by @react-native-ml-kit/text-recognition v2.
// Tamil is intentionally listed separately as unsupported by this engine.
export const OCR_SCRIPT_OPTIONS = Object.freeze([
  { key: 'LATIN', label: 'English / Latin', script: 'Latin' },
  { key: 'DEVANAGARI', label: 'Hindi / Devanagari', script: 'Devanagari' },
  { key: 'CHINESE', label: 'Chinese', script: 'Chinese' },
  { key: 'JAPANESE', label: 'Japanese', script: 'Japanese' },
  { key: 'KOREAN', label: 'Korean', script: 'Korean' },
]);

export const OCR_UNSUPPORTED_SCRIPTS = Object.freeze([
  { key: 'TAMIL', label: 'Tamil', reason: 'தற்போதைய ML Kit OCR package-ல் தமிழ் எழுத்துமுறை இல்லை. தமிழ் உரைக்கு துல்லியம் உறுதி செய்ய முடியாது.' },
]);

export function getOcrScriptOption(key) {
  return OCR_SCRIPT_OPTIONS.find((option) => option.key === key) || OCR_SCRIPT_OPTIONS[0];
}
