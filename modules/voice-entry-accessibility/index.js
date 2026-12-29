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

export const startVoiceForegroundService = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return true;
  try {
    return await nativeModule.startVoiceForegroundService();
  } catch (_) {
    return false;
  }
};

export const stopVoiceForegroundService = async () => {
  if (Platform.OS !== 'android' || !nativeModule) return true;
  try {
    return await nativeModule.stopVoiceForegroundService();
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

export const insertIntoFocusedAccessibilityField = async (value, target) => {
  if (Platform.OS !== 'android' || !nativeModule || !target) return false;
  const { appPackage, viewId, windowId } = target;
  if (!appPackage || !viewId || !windowId) return false;
  try {
    return await nativeModule.insertIntoFocusedField(
      String(value ?? ''),
      String(appPackage),
      String(viewId),
      String(windowId)
    );
  } catch (_) {
    return false;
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

export const requestConfirmedExternalInsert = async (value, target) => {
  if (Platform.OS !== 'android' || !nativeModule || !target) return false;
  const { appPackage, viewId, windowId } = target;
  if (!appPackage || !viewId || !windowId) return false;
  try {
    return await nativeModule.requestConfirmedInsert(
      String(value ?? ''),
      String(appPackage),
      String(viewId),
      String(windowId)
    );
  } catch (_) {
    return false;
  }
};
