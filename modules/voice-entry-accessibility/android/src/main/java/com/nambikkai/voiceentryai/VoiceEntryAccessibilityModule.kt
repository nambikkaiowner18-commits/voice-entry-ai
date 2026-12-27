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
      matcher.any { it.equals(expected.flattenToString(), ignoreCase = true) }
    }

    Function("isConnected") {
      VoiceEntryAccessibilityService.isConnected()
    }

    Function("getFocusedFieldInfo") {
      VoiceEntryAccessibilityService.getFocusedFieldInfo()
    }

    Function("requestConfirmedInsert") { value: String, appPackage: String, viewId: String, windowId: String ->
      VoiceEntryAccessibilityService.requestConfirmedInsert(value, appPackage, viewId, windowId)
    }

    Function("openSettings") {
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

  }
}
