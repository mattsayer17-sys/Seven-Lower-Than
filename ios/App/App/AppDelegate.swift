import UIKit
import StoreKit
import Capacitor
import AVFoundation
import CoreHaptics

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // Push: hand the device token (or the failure) to the Capacitor PushNotifications plugin
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// MARK: - Shiphead native sound and heartbeat

/// Plugin "ShipNative": keeps game sound on through the silent switch, and plays a real lub-dub with Core Haptics.
@objc(ShipNativePlugin)
public class ShipNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShipNativePlugin"
    public let jsName = "ShipNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "captainPack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareInvite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareReplay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playEffect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopEffects", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAudioSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "heartbeat", returnType: CAPPluginReturnPromise)
    ]

    private var engine: CHHapticEngine?
    // Keep audio session setup and decoding off the main thread, including the opening deal.
    private let audioQueue = DispatchQueue(label: "com.playshiphead.effects", qos: .userInitiated)
    private var players: [String: [AVAudioPlayer]] = [:]
    private let effects: Set<String> = ["play","deal","burn","stung","pick","boom","heart","win","lose","rise"]

    @objc func playEffect(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), effects.contains(name),
              let url = Bundle.main.url(forResource: name, withExtension: "mp3", subdirectory: "public/sfx")
        else { call.reject("Missing sound"); return }
        let volume = Float(min(1, max(0, call.getDouble("volume") ?? 0.8)))
        let requested = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.async { [weak self] in
            guard let self = self, UIApplication.shared.applicationState == .active else { call.resolve(); return }
            self.audioQueue.async {
                // Discard stale cues rather than playing a backlog when audio wakes.
                guard ProcessInfo.processInfo.systemUptime - requested < 0.5 else { call.resolve(); return }
                do {
                    let player: AVAudioPlayer
                    if let idle = self.players[name]?.first(where: { !$0.isPlaying }) {
                        player = idle
                        player.currentTime = 0
                    } else {
                        guard (self.players[name]?.count ?? 0) < 4 else { call.resolve(); return }
                        player = try AVAudioPlayer(contentsOf: url)
                        self.players[name, default: []].append(player)
                    }
                    player.volume = volume
                    guard player.play() else { call.reject("Could not start sound"); return }
                    call.resolve()
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func stopEffects(_ call: CAPPluginCall) {
        audioQueue.async { [weak self] in
            self?.players.values.forEach { pool in pool.forEach { $0.stop() } }
            self?.players.removeAll()
            call.resolve()
        }
    }

    @objc func captainPack(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? "check"
        let id = "com.playshiphead.app.captain"
        Task { @MainActor in
            do {
                if action == "restore" { try await AppStore.sync() }
                let product = try? await Product.products(for: [id]).first
                if action == "buy" {
                    guard let item = product, item.type == .nonConsumable else {
                        call.reject("Pack unavailable")
                        return
                    }
                    switch try await item.purchase() {
                    case .success(.verified(let transaction)):
                        guard transaction.productID == id else { call.reject("Unexpected product"); return }
                        await transaction.finish()
                    case .success(.unverified(_, _)): call.reject("Purchase not verified"); return
                    case .pending: call.reject("Approval pending"); return
                    default: call.reject("Purchase cancelled"); return
                    }
                }
                var owned = false
                for await result in Transaction.currentEntitlements {
                    if case .verified(let transaction) = result,
                       transaction.productID == id, transaction.revocationDate == nil {
                        owned = true
                        await transaction.finish()
                    }
                }
                call.resolve(["owned": owned, "price": product?.type == .nonConsumable ? (product?.displayPrice ?? "") : ""])
            } catch { call.reject("Store unavailable") }
        }
    }

    @objc func shareInvite(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), text.count <= 240 else {
            call.reject("Invalid invite")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let host = self?.bridge?.viewController, host.presentedViewController == nil else {
                call.reject("Share sheet unavailable")
                return
            }
            let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, error in
                if let error = error { call.reject(error.localizedDescription) }
                else { call.resolve(["shared": completed]) }
            }
            host.present(sheet, animated: true)
        }
    }

    @objc func shareReplay(_ call: CAPPluginCall) {
        guard let raw = call.getString("data"), raw.utf8.count <= 16000000,
              let data = Data(base64Encoded: raw), data.count > 12,
              data[4..<8] == Data("ftyp".utf8)
        else { call.reject("Invalid replay"); return }
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("Shiphead-\(UUID().uuidString)")
            .appendingPathExtension("mp4")
        do { try data.write(to: url, options: .atomic) }
        catch { call.reject("Cannot prepare replay"); return }
        DispatchQueue.main.async { [weak self] in
            guard let host = self?.bridge?.viewController, host.presentedViewController == nil else {
                try? FileManager.default.removeItem(at: url)
                call.reject("Share sheet unavailable")
                return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, error in
                try? FileManager.default.removeItem(at: url)
                if let error = error { call.reject(error.localizedDescription) }
                else { call.resolve(["shared": completed]) }
            }
            host.present(sheet, animated: true)
        }
    }

    // Playback category: the card sounds play even with the ring/silent switch on, and music elsewhere keeps playing.
    @objc func setAudioSession(_ call: CAPPluginCall) {
        audioQueue.async {
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
                try session.setActive(true)
                call.resolve()
            } catch {
                call.reject("audio session: \(error.localizedDescription)")
            }
        }
    }

    // One lub-dub: a firm tap with a short rumble, then a softer tap 0.28 s later.
    @objc func heartbeat(_ call: CAPPluginCall) {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else {
            call.resolve(["haptics": false])
            return
        }
        do {
            if engine == nil {
                let e = try CHHapticEngine()
                e.isAutoShutdownEnabled = true
                e.resetHandler = { [weak self] in try? self?.engine?.start() }
                engine = e
            }
            try engine?.start()
            let events: [CHHapticEvent] = [
                tap(at: 0, intensity: 1.0, sharpness: 0.9),
                rumble(at: 0, length: 0.14, intensity: 1.0),
                tap(at: 0.28, intensity: 1.0, sharpness: 0.8),
                rumble(at: 0.28, length: 0.12, intensity: 0.9)
            ]
            let pattern = try CHHapticPattern(events: events, parameters: [])
            let player = try engine?.makePlayer(with: pattern)
            try player?.start(atTime: CHHapticTimeImmediate)
            call.resolve(["haptics": true])
        } catch {
            call.reject("haptics: \(error.localizedDescription)")
        }
    }

    private func tap(at t: TimeInterval, intensity: Float, sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticTransient, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
        ], relativeTime: t)
    }

    private func rumble(at t: TimeInterval, length: TimeInterval, intensity: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.2)
        ], relativeTime: t, duration: length)
    }
}

/// The app's root view: a Capacitor bridge view that also registers ShipNative.
class ShipViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ShipNativePlugin())
    }
}
