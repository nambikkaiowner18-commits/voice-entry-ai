import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

let nativeModule = null;
if (Platform.OS === 'android') {
  try {
    nativeModule = requireNativeModule('VoiceEntryAccessibility');
  } catch (_) {
    nativeModule = null;
  }
}

export const isAccessibilityServiceEnabled = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return false;
  try {
    return await nativeModule.isEnabled();
  } catch (_) {
    return false;
  }
};

export const isAccessibilityServiceConnected = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return false;
  try {
    return await nativeModule.isConnected();
  } catch (_) {
    return false;
  }
};

export const getFocusedAccessibilityFieldInfo = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return null;
  try {
    return await nativeModule.getFocusedFieldInfo();
  } catch (_) {
    return null;
  }
};

export const openAccessibilitySettings = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return false;
  try {
    return await nativeModule.openSettings();
  } catch (_) {
    return false;
  }
};

export const insertTextIntoFocusedField = async (value) => {
  if (Platform.OS !== 'android' || !nativeModule) {
    return { ok: false, reason: 'android_native_module_unavailable' };
  }
  try {
    return await nativeModule.insertText(String(value ?? ''));
  } catch (_) {
    return { ok: false, reason: 'native_bridge_error' };
  }
};

export const requestConfirmedExternalInsert = async (value) => {
  if (Platform.OS !== 'android' || !nativeModule) return false;
  try {
    return await nativeModule.requestConfirmedInsert(String(value ?? ''));
  } catch (_) {
    return false;
  }
};
