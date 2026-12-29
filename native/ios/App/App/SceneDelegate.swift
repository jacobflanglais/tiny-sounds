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
            self.ask(call, retry: false)
        }
    }

    @MainActor
    private func ask(_ call: CAPPluginCall, retry: Bool) {
        guard let host = bridge?.viewController, host.viewIfLoaded?.window != nil,
              host.presentedViewController == nil else {
            call.reject("Parent controls are unavailable. Please try again.")
            return
        }
        let a = Int.random(in: 12...49)
        let b = Int.random(in: 12...49)
        let question = "What is \(a) + \(b)?"
        let alert = UIAlertController(title: "For grown-ups",
                                      message: retry ? "Try again. " + question : question,
                                      preferredStyle: .alert)
        alert.addTextField { field in
            field.placeholder = "Your answer"
            field.accessibilityLabel = "Your answer"
            field.keyboardType = .numberPad
            field.autocorrectionType = .no
            field.clearButtonMode = .whileEditing
        }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
            call.resolve(["approved": false])
        })
        alert.addAction(UIAlertAction(title: "Open", style: .default) { [weak alert] _ in
            if alert?.textFields?.first?.text == String(a + b) {
                call.resolve(["approved": true])
            } else {
                // Wait for the dismissed alert to leave the presentation stack.
                DispatchQueue.main.async {
                    if let transition = alert?.transitionCoordinator,
                       transition.animate(alongsideTransition: nil, completion: { _ in
                           self.ask(call, retry: true)
                       }) { return }
                    self.ask(call, retry: true)
                }
            }
        })
        host.present(alert, animated: true) {
            alert.textFields?.first?.becomeFirstResponder()
        }
    }
}
