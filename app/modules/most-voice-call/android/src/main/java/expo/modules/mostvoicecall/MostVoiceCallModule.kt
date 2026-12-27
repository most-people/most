package expo.modules.mostvoicecall

import android.content.Intent
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.delay

class MostVoiceCallModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MostVoiceCall")
    // tick: once a second, also in the background, where JS timers stop.
    // hangup: the button in the notification, or the service was stopped.
    // audio: { speaker, headset, interrupted }
    Events("tick", "hangup", "audio")
    OnCreate {
      VoiceCallService.observer = { name, data -> sendEvent(name, data) }
    }
    OnDestroy {
      VoiceCallService.observer = null
      appContext.reactContext?.let { it.stopService(Intent(it, VoiceCallService::class.java)) }
    }
    AsyncFunction("start") Coroutine { title: String, body: String, hangUpLabel: String ->
      val context = appContext.reactContext ?: error("Application is unavailable")
      context.startForegroundService(Intent(context, VoiceCallService::class.java)
        .putExtra("title", title).putExtra("body", body).putExtra("hangUpLabel", hangUpLabel))
      var attempts = 0
      while (VoiceCallService.current == null && attempts++ < 20) delay(100)
      check(VoiceCallService.current != null) { "Voice call service did not start" }
    }
    AsyncFunction("stop") {
      VoiceCallService.current?.finish()
    }
    Function("setSpeaker") { enabled: Boolean -> VoiceCallService.current?.setSpeaker(enabled) }
    // Takes the audio back after another app or a phone call had it.
    Function("resume") { VoiceCallService.current?.requestFocus() ?: false }
  }
}
