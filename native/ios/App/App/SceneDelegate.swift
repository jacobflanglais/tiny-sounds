import UIKit
import AuthenticationServices
import AVFoundation
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        if window == nil { window = UIWindow(windowScene: windowScene) }
        window?.rootViewController = TinySoundsController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

final class TinySoundsController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(GoogleLoginPlugin())
        bridge?.registerPluginInstance(ParentGatePlugin())
        bridge?.registerPluginInstance(SoundRecorderPlugin())
        bridge?.registerPluginInstance(BoardMediaPlugin())
    }
}

@objc(GoogleLoginPlugin)
public final class GoogleLoginPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "GoogleLoginPlugin"
    public let jsName = "GoogleLogin"
    public let pluginMethods = ["open"].compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var browser: ASWebAuthenticationSession?
    private var anchor: UIWindow?

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.browser == nil, let window = self.bridge?.viewController?.view.window,
                  let challenge = call.getString("challenge"), challenge.range(of: "^[a-zA-Z0-9_-]{43}$", options: .regularExpression) != nil,
                  let url = URL(string: "https://jacobflanglais.github.io/tiny-sounds/#ios-google=" + challenge)
            else { call.reject("Could not open Google login."); return }
            self.anchor = window
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "tinysounds-ios") { url, _ in
                DispatchQueue.main.async {
                    self.browser = nil
                    self.anchor = nil
                    guard let url, url.scheme == "tinysounds-ios", url.host == "oauth", url.path == "/return",
                          let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "code" })?.value
                    else { call.reject("Google login cancelled. Try again when ready."); return }
                    call.resolve(["code": code])
                }
            }
            self.browser = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            if !session.start() {
                self.browser = nil
                self.anchor = nil
                call.reject("Could not start Google login.")
            }
        }
    }
}

// Keep the field and keyboard in UIKit, independent of WKWebView focus.
@objc(ParentGatePlugin)
public final class ParentGatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ParentGatePlugin"
    public let jsName = "ParentGate"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise)
    ]

    @objc func check(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.viewIfLoaded?.window != nil,
                  host.presentedViewController == nil else {
                call.reject("Parent controls are unavailable. Please try again.")
                return
            }
            let gate = GrownUpViewController()
            gate.overrideUserInterfaceStyle = call.getBool("dark", false) ? .dark : .light
            gate.highContrast = call.getBool("highContrast", false)
            gate.onFinish = { approved in call.resolve(["approved": approved]) }
            gate.modalPresentationStyle = .overFullScreen
            gate.modalTransitionStyle = .crossDissolve
            host.present(gate, animated: !UIAccessibility.isReduceMotionEnabled)
        }
    }
}

private final class GrownUpViewController: UIViewController {
    var onFinish: ((Bool) -> Void)?
    var highContrast = false
    private let scroll = UIScrollView()
    private let question = UILabel()
    private let field = UITextField()
    private let errorLabel = UILabel()
    private let submit = UIButton(type: .system)
    private var answer = 0
    private var lastSize = CGSize.zero

    override func viewDidLoad() {
        super.viewDidLoad()
        view.accessibilityViewIsModal = true
        let dark = overrideUserInterfaceStyle == .dark
        let forest = UIColor(red: 38/255, green: 62/255, blue: 52/255, alpha: 1)
        let cream = UIColor(red: 246/255, green: 242/255, blue: 233/255, alpha: 1)
        let ink: UIColor = highContrast ? .black : (dark ? cream : forest)
        let paper: UIColor = highContrast ? .white : (dark ? UIColor(red: 0.08, green: 0.15, blue: 0.12, alpha: 1) : cream)
        view.backgroundColor = forest.withAlphaComponent(dark ? 0.72 : 0.42)

        let title = UILabel()
        title.text = "For grown-ups"
        title.accessibilityTraits = .header
        title.textColor = ink
        title.numberOfLines = 0
        title.font = UIFontMetrics(forTextStyle: .title2).scaledFont(for:
            UIFont(name: "Georgia", size: 26) ?? .systemFont(ofSize: 26, weight: .semibold))
        title.adjustsFontForContentSizeCategory = true
        let close = UIButton(type: .system)
        close.setImage(UIImage(systemName: "xmark"), for: .normal)
        close.tintColor = ink
        close.accessibilityLabel = "Return to play"
        close.addTarget(self, action: #selector(cancel), for: .touchUpInside)
        let heading = UIStackView(arrangedSubviews: [title, close])
        heading.alignment = .center
        heading.spacing = 8

        question.textColor = ink
        question.numberOfLines = 0
        question.font = .preferredFont(forTextStyle: .body)
        question.adjustsFontForContentSizeCategory = true
        field.keyboardType = .numberPad
        field.autocorrectionType = .no
        field.accessibilityLabel = "Your answer"
        field.attributedPlaceholder = NSAttributedString(string: "Your answer", attributes: [
            .foregroundColor: ink.withAlphaComponent(highContrast ? 1 : 0.70)
        ])
        field.textAlignment = .center
        field.textColor = ink
        field.tintColor = ink
        field.font = .preferredFont(forTextStyle: .title2)
        field.adjustsFontForContentSizeCategory = true
        field.backgroundColor = dark ? UIColor.white.withAlphaComponent(0.08) : .white
        field.layer.cornerRadius = 14
        field.layer.borderWidth = highContrast ? 2 : 1
        field.layer.borderColor = ink.withAlphaComponent(highContrast ? 1 : 0.5).cgColor
        field.clearButtonMode = .whileEditing
        field.addTarget(self, action: #selector(checkAnswer), for: .editingDidEndOnExit)

        errorLabel.text = "Try again with the new question."
        errorLabel.numberOfLines = 0
        errorLabel.textColor = dark ? .systemOrange : UIColor(red: 0.64, green: 0.22, blue: 0.1, alpha: 1)
        errorLabel.font = .preferredFont(forTextStyle: .subheadline)
        errorLabel.adjustsFontForContentSizeCategory = true
        errorLabel.isHidden = true
        var config = UIButton.Configuration.filled()
        config.title = "Open parent controls"
        config.baseBackgroundColor = ink
        config.baseForegroundColor = paper
        config.cornerStyle = .capsule
        config.titleLineBreakMode = .byWordWrapping
        submit.configuration = config
        submit.addTarget(self, action: #selector(checkAnswer), for: .touchUpInside)

        let card = UIStackView(arrangedSubviews: [heading, question, field, errorLabel, submit])
        card.axis = .vertical
        card.spacing = 14
        card.backgroundColor = paper
        card.layer.cornerRadius = 25
        card.isLayoutMarginsRelativeArrangement = true
        card.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 14, leading: 22, bottom: 22, trailing: 22)

        // Center above the docked keyboard. Allow scrolling in landscape and at large text sizes.
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.keyboardDismissMode = .interactive
        scroll.translatesAutoresizingMaskIntoConstraints = false
        card.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(scroll)
        scroll.addSubview(card)
        let safe = view.safeAreaLayoutGuide
        let frame = scroll.frameLayoutGuide
        let content = scroll.contentLayoutGuide
        let width = card.widthAnchor.constraint(equalToConstant: 380)
        width.priority = .defaultHigh
        let fit = content.heightAnchor.constraint(equalTo: frame.heightAnchor)
        fit.priority = UILayoutPriority(2)
        let wrap = content.heightAnchor.constraint(equalTo: card.heightAnchor, constant: 24)
        wrap.priority = UILayoutPriority(1)
        NSLayoutConstraint.activate([
            scroll.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            scroll.topAnchor.constraint(equalTo: safe.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
            content.widthAnchor.constraint(equalTo: frame.widthAnchor),
            content.heightAnchor.constraint(greaterThanOrEqualTo: frame.heightAnchor),
            content.heightAnchor.constraint(greaterThanOrEqualTo: card.heightAnchor, constant: 24),
            fit, wrap, width,
            card.centerXAnchor.constraint(equalTo: content.centerXAnchor),
            card.centerYAnchor.constraint(equalTo: content.centerYAnchor),
            card.widthAnchor.constraint(lessThanOrEqualTo: frame.widthAnchor, constant: -28),
            close.widthAnchor.constraint(equalToConstant: 44),
            close.heightAnchor.constraint(equalToConstant: 44),
            field.heightAnchor.constraint(greaterThanOrEqualToConstant: 50),
            submit.heightAnchor.constraint(greaterThanOrEqualToConstant: 50)
        ])
        newQuestion()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        field.becomeFirstResponder()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard scroll.bounds.size != lastSize else { return }
        lastSize = scroll.bounds.size
        showEntry()
    }

    private func showEntry() {
        let entry = field.convert(field.bounds, to: scroll)
        let group = entry.union(submit.convert(submit.bounds, to: scroll)).insetBy(dx: 0, dy: -8)
        let prompt = question.convert(question.bounds, to: scroll).union(entry)
        let all = prompt.union(group)
        let target = [all, prompt, entry].first { $0.height <= scroll.bounds.height }
        scroll.scrollRectToVisible(target ?? entry, animated: false)
    }

    private func newQuestion() {
        let a = Int.random(in: 2...6)
        let b = Int.random(in: 1...3)
        answer = a + b
        question.text = "What is \(a) plus \(b)?"
        field.accessibilityLabel = "Your answer. What is \(a) plus \(b)?"
        field.text = ""
    }

    @objc private func checkAnswer() {
        let digits = (field.text ?? "").compactMap { $0.isNumber ? $0.wholeNumberValue : nil }
        guard field.text?.count == 1, digits.first == answer else {
            newQuestion()
            errorLabel.isHidden = false
            view.layoutIfNeeded()
            field.becomeFirstResponder()
            showEntry()
            UIAccessibility.post(notification: .announcement, argument: "Try again. " + (question.text ?? ""))
            return
        }
        finish(true)
    }

    @objc private func cancel() { finish(false) }

    override func accessibilityPerformEscape() -> Bool {
        cancel()
        return true
    }

    private func finish(_ approved: Bool) {
        guard let completion = onFinish else { return }
        onFinish = nil
        view.endEditing(true)
        completion(approved)
        dismiss(animated: !UIAccessibility.isReduceMotionEnabled)
    }
}

// WKWebView microphone support varies by origin. Keep raw takes private and bounded.
private let audioQueue = DispatchQueue(label: "tiny-sounds.audio", qos: .userInitiated)

@objc(SoundRecorderPlugin)
public final class SoundRecorderPlugin: CAPPlugin, CAPBridgedPlugin, @unchecked Sendable {
    public let identifier = "SoundRecorderPlugin"
    public let jsName = "SoundRecorder"
    public let pluginMethods = ["start", "stop", "cancel", "level"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private lazy var session = AVAudioSession.sharedInstance()
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private var recorder: AVAudioRecorder?
    private var file: URL?
    private var current: String?

    @objc func start(_ call: CAPPluginCall) {
        audioQueue.async {
            guard let id = call.getString("id"), self.current == nil else {
                call.reject("Microphone busy")
                return
            }
            self.current = id
            self.session.requestRecordPermission { allowed in
                DispatchQueue.main.async {
                    let foreground = UIApplication.shared.applicationState != .background
                    audioQueue.async { self.begin(call, id: id, allowed: allowed, foreground: foreground) }
                }
            }
        }
    }

    private func begin(_ call: CAPPluginCall, id: String, allowed: Bool, foreground: Bool) {
        guard self.current == id else { call.reject("Cancelled"); return }
        guard allowed, foreground else {
            self.clear()
            call.reject(allowed ? "Interrupted" : "Microphone denied")
            return
        }
        do {
            self.previous = (self.session.category, self.session.mode, self.session.categoryOptions)
            try self.session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try self.session.setActive(true)
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".wav")
            self.file = url
            let settings: [String: Any] = [
                AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 22050,
                AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false
            ]
            let mic = try AVAudioRecorder(url: url, settings: settings)
            mic.isMeteringEnabled = true
            self.recorder = mic
            guard mic.record(forDuration: call.getInt("seconds") == 5 ? 5 : 15) else {
                self.clear()
                call.reject("Could not record")
                return
            }
            call.resolve()
        } catch {
            self.clear()
            call.reject("Could not start microphone")
        }
    }

    @objc func level(_ call: CAPPluginCall) {
        audioQueue.async {
            self.recorder?.updateMeters()
            call.resolve(["db": Double(self.recorder?.averagePower(forChannel: 0) ?? -160)])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        audioQueue.async {
            guard self.current == call.getString("id"), let url = self.file else {
                call.reject("Recording unavailable")
                return
            }
            self.recorder?.stop()
            let audio = try? Data(contentsOf: url)
            self.clear()
            guard let audio = audio, audio.count > 44 else { call.reject("Empty recording"); return }
            call.resolve(["audio": audio.base64EncodedString()])
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        audioQueue.async {
            if self.current == call.getString("id") { self.clear() }
            call.resolve()
        }
    }

    private func clear() {
        recorder?.stop()
        recorder = nil
        if let url = file { try? FileManager.default.removeItem(at: url) }
        file = nil
        current = nil
        if let (category, mode, options) = previous {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(category, mode: mode, options: options)
            previous = nil
        }
    }
}

// Own playback on the same side of the WebView as microphone capture.
@objc(BoardMediaPlugin)
public final class BoardMediaPlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate, UIDocumentPickerDelegate, @unchecked Sendable {
    public let identifier = "BoardMediaPlugin"
    public let jsName = "BoardMedia"
    public let pluginMethods = ["play", "halt", "gain", "levels", "preparePlayback", "speak", "saveBackup"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private struct Track {
        let player: AVAudioPlayer
        let call: CAPPluginCall
        let end: TimeInterval
        let fade: TimeInterval
        let level: Double
    }
    private var tracks: [String: Track] = [:]
    private var timer: DispatchSourceTimer?
    private var ceiling = 0.65
    private let voice = AVSpeechSynthesizer()
    private var speech: (AVSpeechUtterance, CAPPluginCall)?
    private var exporting: (URL, CAPPluginCall)?

    private func activate() throws {
        let session = AVAudioSession.sharedInstance()
        if session.category != .playback { try session.setCategory(.playback, mode: .default) }
        try session.setActive(true)
    }

    // Explore mixes effects and narration in WKWebView. Give it the same
    // media session as Play without starting a silent native audio track.
    @objc func preparePlayback(_ call: CAPPluginCall) {
        audioQueue.async {
            do {
                try self.activate()
                call.resolve()
            } catch { call.reject("Playback unavailable") }
        }
    }

    private func finish(_ id: String) {
        guard let track = tracks.removeValue(forKey: id) else { return }
        track.player.stop()
        track.call.resolve()
        if tracks.isEmpty { timer?.cancel(); timer = nil }
    }

    private func refresh() {
        let limit = ceiling / Double(max(1, tracks.count))
        for (id, track) in tracks {
            let left = track.end - track.player.currentTime
            if left <= 0 || !track.player.isPlaying { finish(id); continue }
            track.player.volume = Float(min(1, track.level) * limit * min(1, left / track.fade))
        }
    }

    // Return one amplitude per playing clip, on the same queue as play and halt.
    @objc func levels(_ call: CAPPluginCall) {
        audioQueue.async {
            var levels: [String: Double] = [:]
            for (id, track) in self.tracks where track.player.isPlaying {
                let player = track.player
                player.updateMeters()
                let db = (0..<player.numberOfChannels).map { player.averagePower(forChannel: $0) }.max() ?? -160
                levels[id] = pow(10.0, Double(db) / 20)
            }
            call.resolve(["levels": levels])
        }
    }

    @objc func gain(_ call: CAPPluginCall) {
        audioQueue.async {
            self.ceiling = min(0.85, max(0, call.getDouble("gain") ?? 0.65))
            self.refresh()
            call.resolve()
        }
    }

    @objc func play(_ call: CAPPluginCall) {
        audioQueue.async { [self] in
            guard let id = call.getString("id"), let encoded = call.getString("audio"),
                  let data = Data(base64Encoded: encoded) else { call.reject("Missing audio"); return }
            do {
                try self.activate()
                let player = try AVAudioPlayer(data: data)
                let start = max(0, min(0.95, call.getDouble("start") ?? 0)) * player.duration
                let end = min(player.duration * (call.getDouble("end") ?? 1), start + (call.getDouble("limit") ?? 15))
                guard end > start else { call.reject("Empty clip"); return }
                self.ceiling = min(0.85, max(0, call.getDouble("gain") ?? 0.65))
                player.isMeteringEnabled = true
                player.currentTime = start
                player.volume = 0
                guard player.play() else { call.reject("Playback unavailable"); return }
                self.tracks[id] = Track(player: player, call: call, end: end,
                    fade: min((end - start) / 2, call.getBool("calm") == true ? 1.2 : 0.5),
                    level: call.getDouble("volume") ?? 1)
                self.refresh()
                if self.timer == nil && !self.tracks.isEmpty {
                    let timer = DispatchSource.makeTimerSource(queue: audioQueue)
                    timer.schedule(deadline: .now() + .milliseconds(25), repeating: .milliseconds(25))
                    timer.setEventHandler { [weak self] in self?.refresh() }
                    self.timer = timer
                    timer.resume()
                }
            } catch { call.reject("Cannot open audio") }
        }
    }

    @objc func halt(_ call: CAPPluginCall) {
        audioQueue.async {
            if let id = call.getString("id") { self.finish(id) }
            else {
                for key in Array(self.tracks.keys) { self.finish(key) }
                DispatchQueue.main.async { self.stopSpeech() }
            }
            call.resolve()
        }
    }

    private func stopSpeech() {
        let pending = speech
        speech = nil
        voice.stopSpeaking(at: .immediate)
        pending?.1.resolve()
    }

    @objc func speak(_ call: CAPPluginCall) {
        audioQueue.async {
            do { try self.activate() } catch { call.reject("Speech unavailable"); return }
            DispatchQueue.main.async { self.speakOnMain(call) }
        }
    }

    // Prefer an installed, higher-quality US English voice for short prompts.
    // Keep the system default when no enhanced voice has been downloaded.
    private lazy var promptVoice: AVSpeechSynthesisVoice? = {
        let standard = AVSpeechSynthesisVoice(language: "en-US")
        let installed = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language == "en-US" && $0.quality.rawValue > AVSpeechSynthesisVoiceQuality.default.rawValue
        }
        return installed.max { $0.quality.rawValue < $1.quality.rawValue } ?? standard
    }()

    private func speakOnMain(_ call: CAPPluginCall) {
        self.stopSpeech()
        guard let text = call.getString("text"), let english = promptVoice
        else { call.reject("English voice unavailable"); return }
        let phrase = AVSpeechUtterance(string: text)
        phrase.voice = english
        phrase.volume = Float(call.getDouble("gain") ?? 0.65)
        phrase.rate = 0.46
        self.voice.delegate = self
        self.speech = (phrase, call)
        self.voice.speak(phrase)
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        if speech?.0 === utterance { speech?.1.resolve(); speech = nil }
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        if speech?.0 === utterance { speech?.1.resolve(); speech = nil }
    }

    @objc func saveBackup(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.exporting == nil, let host = self.bridge?.viewController,
                  host.presentedViewController == nil, let contents = call.getString("json")
            else { call.reject("Close other dialogs and retry."); return }
            let filename = "Tiny Sounds \(Int(Date().timeIntervalSince1970)).json"
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
            do {
                try Data(contents.utf8).write(to: url, options: [.atomic, .completeFileProtection])
                self.exporting = (url, call)
                let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
                picker.delegate = self
                host.present(picker, animated: true)
            } catch { call.reject("Could not prepare the backup. Check free storage.") }
        }
    }

    private func completeExport(_ saved: Bool) {
        guard let (url, call) = exporting else { return }
        exporting = nil
        try? FileManager.default.removeItem(at: url)
        call.resolve(["saved": saved])
    }
    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { completeExport(false) }
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        completeExport(!urls.isEmpty)
    }
}
