import AVFoundation
import ExpoModulesCore

// Speaker and headset choice during a voice call. WebRTC owns the audio
// session and the background audio mode keeps the call alive, so unlike
// Android there is no service and no `tick` here.
public class MostVoiceCallModule: Module {
  private static let headsets: Set<AVAudioSession.Port> = [
    .headphones, .headsetMic, .bluetoothHFP, .bluetoothA2DP, .bluetoothLE, .usbAudio, .carAudio,
  ]

  private var observer: NSObjectProtocol?
  private var speaker = true
  private var headset = false

  public func definition() -> ModuleDefinition {
    Name("MostVoiceCall")
    // audio: { speaker, headset, interrupted }
    Events("tick", "hangup", "audio")

    OnDestroy {
      DispatchQueue.main.async { self.end() }
    }
    AsyncFunction("start") { (_: String, _: String, _: String) in
      self.begin()
    }.runOnQueue(.main)
    AsyncFunction("stop") {
      self.end()
    }.runOnQueue(.main)
    Function("setSpeaker") { (enabled: Bool) in
      DispatchQueue.main.async {
        guard self.observer != nil else { return }
        self.speaker = enabled
        try? AVAudioSession.sharedInstance().overrideOutputAudioPort(enabled ? .speaker : .none)
        self.report()
      }
    }
    // WebRTC takes the audio back by itself.
    Function("resume") { true }
  }

  private func outputs() -> [AVAudioSession.Port] {
    AVAudioSession.sharedInstance().currentRoute.outputs.map(\.portType)
  }

  private func hasHeadset() -> Bool {
    outputs().contains { Self.headsets.contains($0) }
  }

  private func begin() {
    guard observer == nil else { return }
    headset = hasHeadset()
    speaker = !headset
    observer = NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
    ) { [weak self] notification in
      let value = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
      self?.routeChanged(AVAudioSession.RouteChangeReason(rawValue: value) ?? .unknown)
    }
    applySpeaker()
    report()
  }

  private func end() {
    guard let observer else { return }
    NotificationCenter.default.removeObserver(observer)
    self.observer = nil
    try? AVAudioSession.sharedInstance().overrideOutputAudioPort(.none)
  }

  private func routeChanged(_ reason: AVAudioSession.RouteChangeReason) {
    guard observer != nil else { return }
    switch reason {
    case .newDeviceAvailable, .oldDeviceUnavailable:
      let found = hasHeadset()
      // Plugging in a headset moves the call to it. Unplugging moves it to the
      // earpiece, so that a private call is not suddenly heard by everyone.
      if found != headset { speaker = false }
      headset = found
    case .override:
      // Also changed from Control Center.
      speaker = outputs().contains(.builtInSpeaker)
      headset = headset || hasHeadset()
    default:
      break
    }
    applySpeaker()
    report()
  }

  // The system drops the choice when WebRTC sets up the session.
  private func applySpeaker() {
    guard speaker, outputs().contains(.builtInReceiver) else { return }
    try? AVAudioSession.sharedInstance().overrideOutputAudioPort(.speaker)
  }

  private func report() {
    sendEvent("audio", ["speaker": speaker, "headset": headset, "interrupted": false])
  }
}
