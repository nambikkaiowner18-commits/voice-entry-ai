package com.nambikkai.voiceentryai

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import android.text.TextUtils
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VoiceEntryAccessibilityModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VoiceEntryAccessibility")

    Function("isEnabled") {
      val context = appContext.reactContext ?: return@Function false
      val enabledServices = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return@Function false
      val expected = ComponentName(context, VoiceEntryAccessibilityService::class.java)
      val matcher = TextUtils.SimpleStringSplitter(':')
      matcher.setString(enabledServices)
      val expectedName = expected.flattenToString()
      var isEnabled = false
      while (matcher.hasNext()) {
        if (matcher.next().equals(expectedName, ignoreCase = true)) {
          isEnabled = true
          break
        }
      }
      isEnabled
    }

    Function("isConnected") {
      VoiceEntryAccessibilityService.isConnected()
    }

    Function("startVoiceForegroundService") {
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, VoiceEntryMicrophoneService::class.java).apply {
        action = VoiceEntryMicrophoneService.ACTION_START
      }
      try {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (_: Exception) {
        false
      }
    }

    Function("stopVoiceForegroundService") {
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, VoiceEntryMicrophoneService::class.java).apply {
        action = VoiceEntryMicrophoneService.ACTION_STOP
      }
      try {
        context.startService(intent)
        true
      } catch (_: Exception) {
        try {
          context.stopService(Intent(context, VoiceEntryMicrophoneService::class.java))
          true
        } catch (_: Exception) {
          false
        }
      }
    }

    Function("getFocusedFieldInfo") {
      VoiceEntryAccessibilityService.getFocusedFieldInfo()
    }

    Function("insertIntoFocusedField") { value: String, appPackage: String, viewId: String, windowId: String ->
      VoiceEntryAccessibilityService.insertIntoFocusedField(value, appPackage, viewId, windowId)
    }

    Function("requestConfirmedInsert") { value: String, appPackage: String, viewId: String, windowId: String ->
      VoiceEntryAccessibilityService.requestConfirmedInsert(value, appPackage, viewId, windowId)
    }

    Function("openSettings") {
      val context = appContext.reactContext ?: return@Function false
      val serviceComponent = ComponentName(context, VoiceEntryAccessibilityService::class.java)
      val detailIntent = Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS").apply {
        putExtra("android.intent.extra.COMPONENT_NAME", serviceComponent.flattenToString())
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try {
        // Prefer the Voice Entry AI service's own details page so the user does
        // not have to search through the full Accessibility settings list.
        if (detailIntent.resolveActivity(context.packageManager) != null) {
          context.startActivity(detailIntent)
          return@Function true
        }
      } catch (_: Exception) {
        // Some Android/OEM Settings apps do not expose the detail destination.
      }
      return@Function try {
        val fallbackIntent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(fallbackIntent)
        true
      } catch (_: Exception) {
        false
      }
    }

  }
}
