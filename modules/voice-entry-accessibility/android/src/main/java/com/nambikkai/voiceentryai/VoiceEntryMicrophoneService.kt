package com.nambikkai.voiceentryai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.app.PendingIntent
import android.os.Build
import android.os.IBinder
import android.content.pm.ServiceInfo

/**
 * Keeps an explicit Voice Mode session visible to Android while the user
 * switches to another app. Speech recognition itself remains managed by
 * expo-speech-recognition in the app process.
 */
class VoiceEntryMicrophoneService : Service() {
  companion object {
    private const val CHANNEL_ID = "voice_entry_active_voice_mode"
    private const val NOTIFICATION_ID = 7301
    const val ACTION_START = "com.nambikkai.voiceentryai.action.START_VOICE"
    const val ACTION_STOP = "com.nambikkai.voiceentryai.action.STOP_VOICE"
  }

  override fun onCreate() {
    super.onCreate()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Voice Mode",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Shown while Voice Entry AI is actively listening."
        setShowBadge(false)
      }
      getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }

    val stopIntent = Intent(this, VoiceEntryMicrophoneService::class.java).apply {
      action = ACTION_STOP
    }
    val stopPendingIntent = PendingIntent.getService(
      this,
      NOTIFICATION_ID,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }.setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Voice Entry AI is listening")
      .setContentText("Microphone active. Switch apps to speak; use Stop to finish.")
      .setCategory(Notification.CATEGORY_SERVICE)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(
        Notification.Action.Builder(
          android.R.drawable.ic_media_pause,
          "Stop",
          stopPendingIntent
        ).build()
      )
      .build()

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: Exception) {
      stopSelf()
      return START_NOT_STICKY
    }
    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
