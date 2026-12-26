const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_NAME = '.VoiceEntryAccessibilityService';

function withVoiceEntryAccessibility(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) throw new Error('Android application node was not found.');
    app.service = app.service || [];
    const exists = app.service.some((item) => item.$?.['android:name'] === SERVICE_NAME);
    if (!exists) {
      app.service.push({
        $: {
          'android:name': SERVICE_NAME,
          'android:label': 'Voice Entry AI',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }],
        }],
        'meta-data': [{
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/voice_entry_accessibility_service',
          },
        }],
      });
    }
    return mod;
  });

  config = withDangerousMod(config, ['android', async (mod) => {
    const packageName = mod.android.package;
    if (!packageName) throw new Error('Set expo.android.package before enabling Voice Entry accessibility.');
    const packagePath = packageName.split('.').join('/');
    const javaRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', packagePath);
    const resRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(javaRoot, { recursive: true });
    fs.mkdirSync(resRoot, { recursive: true });

    const serviceSource = `package ${packageName}

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Permission-gated foundation for cross-app form assistance.
 * It deliberately does not read, store, or transmit field contents.
 */
class VoiceEntryAccessibilityService : AccessibilityService() {
  companion object {
    @Volatile private var activeService: VoiceEntryAccessibilityService? = null

    fun isConnected(): Boolean = activeService != null

    /**
     * Returns field metadata only. Never reads the node's current text/value.
     * Password and non-editable fields are excluded.
     */
    fun getFocusedFieldInfo(): Map<String, String>? {
      val service = activeService ?: return null
      val root = service.rootInActiveWindow ?: return null
      val node = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return null
      if (!node.isEditable || node.isPassword || !node.isEnabled || !node.isVisibleToUser) return null
      return mapOf(
        "hint" to (node.hintText?.toString() ?: ""),
        "viewId" to (node.viewIdResourceName ?: ""),
        "className" to (node.className?.toString() ?: "")
      )
    }

    fun insertIntoFocusedField(value: String): Boolean {
      val service = activeService ?: return false
      val root = service.rootInActiveWindow ?: return false
      val node = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
      if (!node.isEditable || node.isPassword || !node.isEnabled || !node.isVisibleToUser) return false
      val args = android.os.Bundle().apply {
        putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value)
      }
      return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    activeService = this
    serviceInfo = serviceInfo.apply {
      eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
        AccessibilityEvent.TYPE_VIEW_FOCUSED or
        AccessibilityEvent.TYPE_VIEW_CLICKED or
        AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
      feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
      flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
        AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
      notificationTimeout = 100
      packageNames = null
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    // Event tracking only. Field contents and labels are intentionally not read.
  }

  override fun onInterrupt() {
    // Keep the service instance; actions still require a currently focused safe field.
  }

  override fun onDestroy() {
    if (activeService === this) activeService = null
    super.onDestroy()
  }
}
`;

    const xmlSource = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeViewFocused|typeViewClicked|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:notificationTimeout="100"
    android:canRetrieveWindowContent="true"
    android:description="@string/voice_entry_accessibility_description"
    android:accessibilityFlags="flagReportViewIds|flagRetrieveInteractiveWindows" />
`;

    const valuesRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/values');
    fs.mkdirSync(valuesRoot, { recursive: true });
    const stringsPath = path.join(valuesRoot, 'voice_entry_accessibility_strings.xml');
    fs.writeFileSync(stringsPath, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="voice_entry_accessibility_description">Allows Voice Entry AI to identify the currently focused editable field when you explicitly enable the service. Field contents are not read or sent.</string>
</resources>
`);
    fs.writeFileSync(path.join(javaRoot, 'VoiceEntryAccessibilityService.kt'), serviceSource);
    fs.writeFileSync(path.join(resRoot, 'voice_entry_accessibility_service.xml'), xmlSource);
    return mod;
  }]);

  return config;
}

module.exports = withVoiceEntryAccessibility;
