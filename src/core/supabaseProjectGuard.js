export const EXPECTED_VOICE_ENTRY_AI_PROJECT_REF = 'ofzzzzyzcwlycofdesnl';

export function getSupabaseProjectRef(projectUrl) {
  const match = String(projectUrl ?? '').trim().match(
    /^https:\/\/([a-z0-9-]+)\.supabase\.co\/?$/i,
  );
  return match?.[1]?.toLowerCase() || null;
}

export function isAllowedVoiceEntryAiProjectUrl(projectUrl) {
  return getSupabaseProjectRef(projectUrl) === EXPECTED_VOICE_ENTRY_AI_PROJECT_REF;
}
