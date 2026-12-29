package com.nambikkai.voiceentryai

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
      }, 15_000L)
      val returned = try {
        service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)
      } catch (_: Exception) {
        false
      }
      if (!returned) clearPendingInsert()
      return returned
    }

    /**
     * Insert a just-recognized value into the exact field currently focused
     * in the external app. The app package, window, stable view ID, editability,
     * visibility, enabled state, and password flag are all revalidated natively.
     */
    fun insertIntoFocusedField(
      value: String,
      expectedPackage: String,
      expectedViewId: String,
      expectedWindowId: String
    ): Boolean {
      val service = activeService ?: return false
      if (value.isBlank() || value.length > 4000) return false
      if (expectedPackage.isBlank() || expectedViewId.isBlank() || expectedWindowId.isBlank()) return false
      val target = getFocusedFieldInfo() ?: return false
      if (
        target["appPackage"] != expectedPackage ||
        target["viewId"] != expectedViewId ||
        target["windowId"] != expectedWindowId
      ) return false
      val root = service.rootInActiveWindow ?: return false
      var focused: AccessibilityNodeInfo? = null
      try {
        if (
          root.packageName?.toString() != expectedPackage ||
          root.windowId.toString() != expectedWindowId
        ) return false
        focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        val node = focused ?: return false
        if (
          !node.isEditable ||
          node.isPassword ||
          !node.isEnabled ||
          !node.isVisibleToUser ||
          node.viewIdResourceName != expectedViewId
        ) return false
        val args = android.os.Bundle().apply {
          putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value)
        }
        val inserted = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        if (inserted) {
          Toast.makeText(service, "Voice Entry AI: Text inserted", Toast.LENGTH_SHORT).show()
        }
        return inserted
      } catch (_: Exception) {
        return false
      } finally {
        focused?.recycle()
        root.recycle()
      }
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
      // Window-state events can belong to the soft keyboard or another system
      // surface while the user is still editing the same external field. Do not
      // discard the field snapshot here; it expires after 60 seconds, and any
      // subsequent external editable-field focus replaces or invalidates it.
      // A confirmed insertion still requires the exact app, window, and view ID.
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
      if (System.currentTimeMillis() - pendingInsertAt > 15_000L) {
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
      // hintText and inputType were added to AccessibilityNodeInfo in API 26.
      // Keep the service safe on older supported Android versions as well.
      val supportsInputMetadata = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O
      val hint = if (supportsInputMetadata) node.hintText?.toString()?.take(120) ?: "" else ""
      val viewId = node.viewIdResourceName?.take(160) ?: ""
      val className = node.className?.toString()?.take(120) ?: ""
      // Input type is structural metadata only; never inspect the field's text/value.
      val inputKind = if (!supportsInputMetadata) {
        "unknown"
      } else {
        when (node.inputType and android.text.InputType.TYPE_MASK_CLASS) {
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
      }
      val eventPackage = event.packageName?.toString() ?: ""
      val eventWindowId = event.windowId.toString()

      val pendingValue = pendingInsertValue
      val pendingTarget = pendingInsertTarget
      if (pendingValue != null && pendingTarget != null) {
        if (System.currentTimeMillis() - pendingInsertAt > 15_000L) {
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
