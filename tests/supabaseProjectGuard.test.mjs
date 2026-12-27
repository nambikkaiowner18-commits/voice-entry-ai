import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPECTED_VOICE_ENTRY_AI_PROJECT_REF,
  getSupabaseProjectRef,
  isAllowedVoiceEntryAiProjectUrl,
} from '../src/core/supabaseProjectGuard.js';

test('recognizes the previously confirmed Voice Entry AI Supabase project', () => {
  assert.equal(getSupabaseProjectRef('https://ofzzzzyzcwlycofdesnl.supabase.co'), EXPECTED_VOICE_ENTRY_AI_PROJECT_REF);
  assert.equal(isAllowedVoiceEntryAiProjectUrl('https://ofzzzzyzcwlycofdesnl.supabase.co/'), true);
});

test('rejects a different Supabase project instead of connecting to it', () => {
  assert.equal(isAllowedVoiceEntryAiProjectUrl('https://nambikkai.supabase.co'), false);
  assert.equal(isAllowedVoiceEntryAiProjectUrl('https://other-project.supabase.co'), false);
});

test('rejects malformed, insecure, custom, and credential-bearing URLs', () => {
  assert.equal(getSupabaseProjectRef('http://ofzzzzyzcwlycofdesnl.supabase.co'), null);
  assert.equal(getSupabaseProjectRef('https://ofzzzzyzcwlycofdesnl.supabase.co.evil.test'), null);
  assert.equal(getSupabaseProjectRef('https://user:pass@ofzzzzyzcwlycofdesnl.supabase.co'), null);
  assert.equal(getSupabaseProjectRef('not-a-url'), null);
});
