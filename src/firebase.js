import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, onAuthStateChanged, signOut,
} from 'firebase/auth';

// Add these values as EXPO_PUBLIC_FIREBASE_* environment variables before building.
// Never commit private service-account credentials or passwords to GitHub.
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let authInstance = null;
if (isFirebaseConfigured) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
}

export const auth = authInstance;

function requireAuth() {
  if (!authInstance) throw new Error('Firebase configuration is missing.');
  return authInstance;
}

export function createEmailAccount(email, password) {
  return createUserWithEmailAndPassword(requireAuth(), email, password);
}

export function signInWithEmail(email, password) {
  return signInWithEmailAndPassword(requireAuth(), email, password);
}

export function sendPasswordReset(email) {
  return sendPasswordResetEmail(requireAuth(), email);
}

export function signOutUser() {
  return signOut(requireAuth());
}

export function subscribeToAuth(callback) {
  if (!authInstance) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, callback);
}
