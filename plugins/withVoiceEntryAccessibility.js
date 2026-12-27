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
import android.os.Handler
import android.os.Looper
import android.widget.Toast

/**
 * Permission-gated foundation for cross-app form assistance.
 * It deliberately does not read, store, or transmit field contents.
 */
class VoiceEntryAccessibilityService : AccessibilityService() {
  companion object {
    @Volatile private var activeService: VoiceEntryAccessibilityService? = null
    @Volatile private var lastFocusedFieldInfo: Map<String, String>? = null
    @Volatile private var lastFocusedFieldAt: Long = 0L
    @Volatile private var pendingInsertValue: String? = null
    @Volatile private var pendingInsertTarget: Map<String, String>? = null
    @Volatile private var pendingInsertAt: Long = 0L
    private val pendingInsertTimeoutHandler = Handler(Looper.getMainLooper())

    fun isConnected(): Boolean = activeService != null

    /**
     * Returns metadata captured from an external focused-field event.
     * Never reads node text/value. Password and non-editable fields are excluded.
     * The snapshot expires after 60 seconds to avoid showing stale field details.
     */
    fun getFocusedFieldInfo(): Map<String, String>? {
      val snapshot = lastFocusedFieldInfo ?: return null
      if (System.currentTimeMillis() - lastFocusedFieldAt > 60_000L) {
        lastFocusedFieldInfo = null
        return null
      }
      return snapshot
    }

    /**
     * Opens Android's recent-apps switcher. The user chooses the target app;
     * insertion occurs only when the same package and stable field ID return.
     */
    fun requestConfirmedInsert(
      value: String,
      expectedPackage: String,
      expectedViewId: String,
      expectedWindowId: String
    ): Boolean {
      val service = activeService ?: return false
      if (value.isBlank() || value.length > 4000) return false
      if (expectedPackage.isBlank() || expectedViewId.isBlank() || expectedWindowId.isBlank()) return false
      val target = getFocusedFieldInfo() ?: return false
      // Re-check the exact identity inside native code at the moment insertion is requested.
      // Do not silently bind a confirmed value to a newer or different focused field.
      if (
        target["appPackage"] != expectedPackage ||
        target["viewId"] != expectedViewId ||
        target["windowId"] != expectedWindowId
      ) return false
      pendingInsertTarget = target
      pendingInsertValue = value
      val requestTime = System.currentTimeMillis()
      pendingInsertAt = requestTime
      pendingInsertTimeoutHandler.removeCallbacksAndMessages(null)
      pendingInsertTimeoutHandler.postDelayed({
        if (pendingInsertAt == requestTime) clearPendingInsert()
      }, 30_000L)
      val returned = service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)
      if (!returned) clearPendingInsert()
      return returned
    }

    private fun clearPendingInsert() {
      pendingInsertTimeoutHandler.removeCallbacksAndMessages(null)
      pendingInsertTarget = null
      pendingInsertValue = null
      pendingInsertAt = 0L
    }

  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    activeService = this
    // Never reuse a field snapshot or pending insertion from an earlier service session.
    clearPendingInsert()
    lastFocusedFieldInfo = null
    lastFocusedFieldAt = 0L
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
    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      // Preserve the confirmed target while Android shows Recents, the launcher,
      // or another system-owned app switcher surface. A different external
      // editable-field focus cancels the pending value below; the exact target
      // package, window, and view ID are still required before insertion.
      if (pendingInsertValue == null && event.packageName?.toString() != packageName) {
        lastFocusedFieldInfo = null
        lastFocusedFieldAt = 0L
      }
      return
    }
    // Some apps retain input focus without emitting TYPE_VIEW_FOCUSED again
    // when the user returns. On content-change events, inspect only the active
    // input node and require the same package + stable view ID before insertion.
    if (
      event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
      pendingInsertValue != null &&
      event.packageName?.toString() == pendingInsertTarget?.get("appPackage")
    ) {
      if (System.currentTimeMillis() - pendingInsertAt > 30_000L) {
        clearPendingInsert()
        return
      }
      val root = rootInActiveWindow ?: return
      var focused: AccessibilityNodeInfo? = null
      try {
        if (
          root.packageName?.toString() != pendingInsertTarget?.get("appPackage") ||
          root.windowId.toString() != pendingInsertTarget?.get("windowId")
        ) {
          clearPendingInsert()
          return
        }
        focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        val candidate = focused ?: return
        val expectedViewId = pendingInsertTarget?.get("viewId").orEmpty()
        val exactTargetMatch =
          candidate.isEditable &&
          !candidate.isPassword &&
          candidate.isEnabled &&
          candidate.isVisibleToUser &&
          expectedViewId.isNotBlank() &&
          candidate.viewIdResourceName == expectedViewId
        if (!exactTargetMatch) {
          // A different active input appeared without a focus event. Cancel
          // rather than leave text queued for a later accidental focus return.
          clearPendingInsert()
          return
        }
        val value = pendingInsertValue ?: return
        val args = android.os.Bundle().apply {
          putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value)
        }
        val inserted = candidate.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        Toast.makeText(
          this,
          if (inserted) "Voice Entry AI: Text inserted" else "Voice Entry AI: Field could not be filled",
          Toast.LENGTH_SHORT
        ).show()
        clearPendingInsert()
      } finally {
        focused?.recycle()
        root.recycle()
      }
      return
    }
    if (event.eventType != AccessibilityEvent.TYPE_VIEW_FOCUSED) return
    // Ignore Voice Entry AI's own controls; retain only the last external app field.
    if (event.packageName?.toString() == packageName) return

    // A new external focus event invalidates the previous field immediately.
    // Never leave an old editable field available when focus moved to a label,
    // button, password field, or an event whose source cannot be inspected.
    lastFocusedFieldInfo = null
    lastFocusedFieldAt = 0L
    val node = event.source ?: run {
      if (pendingInsertValue != null) clearPendingInsert()
      return
    }
    try {
      if (!node.isEditable || node.isPassword || !node.isEnabled || !node.isVisibleToUser) {
        if (pendingInsertValue != null) clearPendingInsert()
        return
      }
      val hint = node.hintText?.toString()?.take(120) ?: ""
      val viewId = node.viewIdResourceName?.take(160) ?: ""
      val className = node.className?.toString()?.take(120) ?: ""
      // Input type is structural metadata only; never inspect the field's text/value.
      val inputKind = when (node.inputType and android.text.InputType.TYPE_MASK_CLASS) {
        android.text.InputType.TYPE_CLASS_TEXT -> {
          when (node.inputType and android.text.InputType.TYPE_MASK_VARIATION) {
            android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
            android.text.InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS -> "email"
            android.text.InputType.TYPE_TEXT_VARIATION_URI -> "url"
            android.text.InputType.TYPE_TEXT_VARIATION_PERSON_NAME -> "person-name"
            android.text.InputType.TYPE_TEXT_VARIATION_POSTAL_ADDRESS -> "address"
            else -> "text"
          }
        }
        android.text.InputType.TYPE_CLASS_NUMBER -> "number"
        android.text.InputType.TYPE_CLASS_PHONE -> "phone"
        android.text.InputType.TYPE_CLASS_DATETIME -> "date-time"
        else -> "unknown"
      }
      val eventPackage = event.packageName?.toString() ?: ""
      val eventWindowId = event.windowId.toString()

      val pendingValue = pendingInsertValue
      val pendingTarget = pendingInsertTarget
      if (pendingValue != null && pendingTarget != null) {
        if (System.currentTimeMillis() - pendingInsertAt > 30_000L) {
          clearPendingInsert()
        } else if (eventPackage != pendingTarget["appPackage"]) {
          // The user focused a different app after confirming. Cancel immediately;
          // never leave text queued for a later accidental return to the target app.
          clearPendingInsert()
          return
        } else {
          val targetViewId = pendingTarget["viewId"].orEmpty()
          val stableMatch = targetViewId.isNotBlank() &&
            viewId == targetViewId &&
            eventWindowId == pendingTarget["windowId"]
          if (stableMatch) {
            val args = android.os.Bundle().apply {
              putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, pendingValue)
            }
            val inserted = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
            Toast.makeText(
              this,
              if (inserted) "Voice Entry AI: Text inserted" else "Voice Entry AI: Field could not be filled",
              Toast.LENGTH_SHORT
            ).show()
            clearPendingInsert()
            return
          } else {
            clearPendingInsert()
          }
        }
        return
      }

      lastFocusedFieldInfo = mapOf(
        "hint" to hint,
        "viewId" to viewId,
        "className" to className,
        "inputKind" to inputKind,
        "appPackage" to eventPackage,
        "windowId" to eventWindowId
      )
      lastFocusedFieldAt = System.currentTimeMillis()
    } finally {
      node.recycle()
    }
  }

  override fun onInterrupt() {
    // An interrupted service must not carry a confirmed value into a later session.
    clearPendingInsert()
    lastFocusedFieldInfo = null
    lastFocusedFieldAt = 0L
  }

  override fun onDestroy() {
    if (activeService === this) {
      activeService = null
      clearPendingInsert()
      lastFocusedFieldInfo = null
      lastFocusedFieldAt = 0L
    }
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
