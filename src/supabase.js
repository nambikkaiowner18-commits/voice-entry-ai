import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { isAllowedVoiceEntryAiProjectUrl } from './core/supabaseProjectGuard';

// Values are supplied through an ignored local .env file or build-time secrets.
// Never put a Supabase secret/service-role key in this client application.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Refuse to initialize against any other project, including unrelated projects in the same account.
export const isSupabaseProjectAllowed = isAllowedVoiceEntryAiProjectUrl(supabaseUrl);
export const isSupabaseConfigured = Boolean(isSupabaseProjectAllowed && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

 // React Native apps must explicitly pause/resume Supabase token refresh
 // as the app moves between foreground and background.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });

  if (AppState.currentState === 'active') {
    supabase.auth.startAutoRefresh();
  }
}

export function createEmailAccount(email, password, displayName = '') {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const normalizedName = String(displayName ?? '').trim();
  if (normalizedName.length > 80) throw new Error('Display name must be 80 characters or fewer.');
  return supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: normalizedName } },
  });
}

export function signInWithEmail(email, password) {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase.auth.signInWithPassword({ email, password });
}

export function sendPasswordReset(email) {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase.auth.resetPasswordForEmail(email);
}

export function signOutUser() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase.auth.signOut();
}

export function subscribeToAuth(callback) {
  if (!supabase) {
    callback(null);
    return () => {};
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null);
  });
  return () => subscription.unsubscribe();
}

export async function fetchMyProfile() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('Please sign in to view your profile.');
  return supabase
    .from('profiles')
    .select('id, display_name, created_at, updated_at')
    .eq('id', user.id)
    .maybeSingle();
}

export async function saveMyProfile(displayName) {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const normalizedName = String(displayName ?? '').trim();
  if (normalizedName.length > 80) {
    throw new Error('Profile name must be 80 characters or fewer.');
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('Please sign in to update your profile.');
  return supabase
    .from('profiles')
    .update({ display_name: normalizedName })
    .eq('id', user.id)
    .select('id, display_name, created_at, updated_at')
    .single();
}
