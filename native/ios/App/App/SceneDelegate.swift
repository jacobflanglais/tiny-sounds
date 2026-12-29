import UIKit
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
        bridge?.registerPluginInstance(ParentGatePlugin())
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
        let a = Int.random(in: 12...49)
        let b = Int.random(in: 12...49)
        answer = a + b
        question.text = "What is \(a) plus \(b)?"
        field.accessibilityLabel = "Your answer. What is \(a) plus \(b)?"
        field.text = ""
    }

    @objc private func checkAnswer() {
        let digits = (field.text ?? "").compactMap { $0.isNumber ? $0.wholeNumberValue : nil }
        guard digits.count == 2, field.text?.count == 2, digits[0] < 10, digits[1] < 10, digits[0] * 10 + digits[1] == answer else {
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
        dismiss(animated: !UIAccessibility.isReduceMotionEnabled) { completion(approved) }
    }
}
