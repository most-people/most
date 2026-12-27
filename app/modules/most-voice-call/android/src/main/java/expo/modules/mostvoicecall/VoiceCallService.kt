package expo.modules.mostvoicecall

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

// Keeps the microphone and the process alive while a voice call runs in the
// background, and owns the phone's call audio: focus, speaker and headset.
// The React client owns the call itself.
class VoiceCallService : Service() {
  companion object {
    @Volatile var current: VoiceCallService? = null
      private set
    var observer: ((String, Map<String, Any>) -> Unit)? = null
    private const val CHANNEL = "mostbox-voice-call"
    private const val NOTIFICATION_ID = 1977
    private const val HANG_UP = "hang-up"
    private const val TICK_MS = 1000L
    private val HEADSETS = setOf(
      AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
      AudioDeviceInfo.TYPE_USB_HEADSET,
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_BLE_HEADSET,
    )
  }

  private val handler = Handler(Looper.getMainLooper())
  private lateinit var audio: AudioManager
  private var wakeLock: PowerManager.WakeLock? = null
  private var speaker = true
  private var headset = false
  private var interrupted = false
  private var finished = false
  private var previousMode = AudioManager.MODE_NORMAL

  private val tick = object : Runnable {
    override fun run() {
      observer?.invoke("tick", emptyMap())
      handler.postDelayed(this, TICK_MS)
    }
  }
  private val focusRequest by lazy {
    AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
      .setAudioAttributes(AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setOnAudioFocusChangeListener({ change ->
        when (change) {
          AudioManager.AUDIOFOCUS_GAIN -> setInterrupted(false)
          // Ducking is for short sounds; the call goes on.
          AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> Unit
          else -> setInterrupted(true)
        }
      }, handler)
      .build()
  }
  private val devices = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = devicesChanged()
    override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = devicesChanged()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == HANG_UP) {
      observer?.invoke("hangup", emptyMap())
      finish()
      return START_NOT_STICKY
    }
    if (intent == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (current != null) return START_NOT_STICKY
    try {
      showNotification(intent)
      wakeLock = getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:voice-call").apply { acquire() }
      audio = getSystemService(AudioManager::class.java)
      previousMode = audio.mode
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      headset = findHeadset() != null
      speaker = !headset
      current = this
      requestFocus()
      // Reports the present devices at once, which also applies the route.
      audio.registerAudioDeviceCallback(devices, handler)
      handler.post(tick)
    } catch (_: Exception) {
      stopSelf()
    }
    return START_NOT_STICKY
  }

  private fun showNotification(intent: Intent) {
    val title = intent.getStringExtra("title")
    getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(CHANNEL, title, NotificationManager.IMPORTANCE_LOW))
    val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val hangUp = PendingIntent.getService(this, 0, Intent(this, javaClass).setAction(HANG_UP), flags)
    val builder = Notification.Builder(this, CHANNEL)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(intent.getStringExtra("body"))
      .setCategory(Notification.CATEGORY_CALL)
      .setOngoing(true).setOnlyAlertOnce(true)
      .setUsesChronometer(true)
      .addAction(Notification.Action.Builder(null, intent.getStringExtra("hangUpLabel"), hangUp).build())
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      builder.setContentIntent(PendingIntent.getActivity(this, 1, it, flags))
    }
    if (Build.VERSION.SDK_INT >= 30)
      startForeground(NOTIFICATION_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    else startForeground(NOTIFICATION_ID, builder.build())
  }

  fun requestFocus(): Boolean {
    if (finished) return false
    val granted = audio.requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    if (granted) {
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      applyRoute()
    }
    setInterrupted(!granted)
    return granted
  }

  fun setSpeaker(enabled: Boolean) = handler.post {
    if (finished) return@post
    speaker = enabled
    applyRoute()
    report()
  }

  private fun setInterrupted(value: Boolean) {
    interrupted = value
    if (!value) applyRoute()
    report()
  }

  private fun findHeadset(): AudioDeviceInfo? =
    if (Build.VERSION.SDK_INT >= 31) audio.availableCommunicationDevices.firstOrNull { it.type in HEADSETS }
    else audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
      // Bluetooth call audio needs a separate link before Android 12.
      .firstOrNull { it.type in HEADSETS && it.type != AudioDeviceInfo.TYPE_BLUETOOTH_SCO }

  private fun devicesChanged() {
    if (finished) return
    val found = findHeadset() != null
    // Plugging in a headset moves the call to it. Unplugging moves it to the
    // earpiece, so that a private call is not suddenly heard by everyone.
    if (found != headset) speaker = false
    headset = found
    applyRoute()
    report()
  }

  private fun applyRoute() {
    if (Build.VERSION.SDK_INT >= 31) {
      val available = audio.availableCommunicationDevices
      val wanted = if (speaker) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
      val device = (if (speaker) null else findHeadset())
        ?: available.firstOrNull { it.type == wanted }
        // Tablets have no earpiece.
        ?: available.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
      if (device != null) audio.setCommunicationDevice(device)
    } else {
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = speaker
    }
  }

  private fun report() {
    observer?.invoke("audio", mapOf("speaker" to speaker, "headset" to headset, "interrupted" to interrupted))
  }

  fun finish() {
    handler.post { stopSelf() }
  }

  override fun onTaskRemoved(rootIntent: Intent?) { stopSelf() }

  override fun onDestroy() {
    finished = true
    handler.removeCallbacksAndMessages(null)
    if (current === this) {
      audio.unregisterAudioDeviceCallback(devices)
      audio.abandonAudioFocusRequest(focusRequest)
      if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice()
      else @Suppress("DEPRECATION") run { audio.isSpeakerphoneOn = false }
      audio.mode = previousMode
      current = null
      // If the system stopped the service, the client must not think the
      // call goes on. After its own stop() it ignores this.
      observer?.invoke("hangup", emptyMap())
    }
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
