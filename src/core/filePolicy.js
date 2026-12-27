// Shared file checks for document picker, scanner imports, and upload flows.
// These checks are a convenience, not a substitute for server-side validation.

export const SUPPORTED_FILE_GROUPS = Object.freeze({
  images: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  pdf: ['application/pdf'],
  documents: [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ],
  spreadsheets: [
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
  ],
});

export const DEFAULT_MAX_FILE_SIZE = 20 * 1024 * 1024;

export function getAllowedMimeTypes(groups = Object.keys(SUPPORTED_FILE_GROUPS)) {
  return [...new Set(groups.flatMap((group) => SUPPORTED_FILE_GROUPS[group] || []))];
}

export function validatePickedFile(file, {
  allowedMimeTypes = getAllowedMimeTypes(),
  maxBytes = DEFAULT_MAX_FILE_SIZE,
} = {}) {
  if (!file || typeof file !== 'object') {
    return { valid: false, reason: 'கோப்பு தேர்ந்தெடுக்கப்படவில்லை.' };
  }

  if (!file.name || typeof file.name !== 'string') {
    return { valid: false, reason: 'கோப்பின் பெயரைப் படிக்க முடியவில்லை.' };
  }

  if (!file.mimeType || !allowedMimeTypes.includes(file.mimeType)) {
    return { valid: false, reason: 'இந்த கோப்பு வகை தற்போது ஆதரிக்கப்படவில்லை.' };
  }

  // Some document providers omit size metadata. Enforce the cap when supplied,
  // but do not reject an otherwise supported file solely because size is unknown.
  if (file.size != null && (!Number.isFinite(file.size) || file.size <= 0)) {
    return { valid: false, reason: 'கோப்பின் அளவைச் சரிபார்க்க முடியவில்லை.' };
  }

  if (Number.isFinite(file.size) && file.size > maxBytes) {
    return { valid: false, reason: 'கோப்பு அனுமதிக்கப்பட்ட அளவை விட பெரியது.' };
  }

  return { valid: true, reason: null };
}
