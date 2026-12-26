import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Values are supplied through an ignored local .env file or build-time secrets.
// Never put a Supabase secret/service-role key in this client application.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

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

export function createEmailAccount(email, password) {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase.auth.signUp({ email, password });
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
