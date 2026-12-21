import UIKit

/// 未指定时沿用系统动态刷新率。各任务可以独立于页面选择是否申请高刷。
public final class MioMotionDisplay: NSObject {
    private(set) static var highRate = false

    public static func setHighRate(enabled: Bool) {
        MioMotion.onMain {
            highRate = enabled
            if #available(iOS 18.0, *) { MotionWindowRate.shared.setEnabled(enabled) }
        }
    }

    @available(iOS 15.0, *)
    static func range(_ maximum: Int, preferHigh: Bool? = nil) -> CAFrameRateRange {
        guard preferHigh ?? highRate, maximum > 60 else { return .default }
        let rate = Float(maximum)
        return CAFrameRateRange(minimum: min(80, rate), maximum: rate, preferred: rate)
    }

    static func maximum(_ view: UIView?) -> Int {
        if let screen = view?.window?.windowScene?.screen { return screen.maximumFramesPerSecond }
        // 只有事件的场景可能没有目标视图，取当前前台窗口的屏幕。
        let active = UIApplication.shared.connectedScenes.first { $0 is UIWindowScene && $0.activationState == .foregroundActive }
        return (active as? UIWindowScene)?.screen.maximumFramesPerSecond ?? 60
    }

    static func schedule(_ link: CADisplayLink, in view: UIView?, preferHigh: Bool? = nil) {
        if #available(iOS 15.0, *), preferHigh ?? highRate {
            link.preferredFrameRateRange = range(maximum(view), preferHigh: preferHigh)
        }
        link.add(to: .main, forMode: .common)
    }
}

/// 只有程序绘制和联动需要显示时钟。等待时释放高刷偏好，到期后按原时间基准采样。
final class MotionFrameClock {
    private(set) var link: CADisplayLink?
    private var wake: Timer?

    func start(after ms: Double, target: NSObject, selector: Selector, in view: UIView?, preferHigh: Bool?) {
        if ms >= 16 {
            stop()
            guard ms.isFinite else { return }
            let timer = Timer(timeInterval: min(ms, 2147483647) / 1000, repeats: false) { [weak self, weak target, weak view] item in
                guard let self = self, let target = target, self.wake === item else { return }
                self.start(after: 0, target: target, selector: selector, in: view, preferHigh: preferHigh)
            }
            wake = timer
            RunLoop.main.add(timer, forMode: .common)
        } else if link == nil {
            wake?.invalidate()
            wake = nil
            let driver = CADisplayLink(target: target, selector: selector)
            MioMotionDisplay.schedule(driver, in: view, preferHigh: preferHigh)
            link = driver
        }
    }

    func stop() {
        wake?.invalidate()
        wake = nil
        link?.invalidate()
        link = nil
    }
}

/// 每个前台窗口场景只保留一个被动偏好。没有更新时不唤醒应用，不注册逐帧回调。
@available(iOS 18.0, *)
final class MotionWindowRate: NSObject {
    static let shared = MotionWindowRate()
    private(set) var links: [ObjectIdentifier: UIUpdateLink] = [:]
    private var enabled = false

    func setEnabled(_ value: Bool) {
        guard enabled != value else { return }
        enabled = value
        let center = NotificationCenter.default
        if value {
            center.addObserver(self, selector: #selector(activate), name: UIScene.didActivateNotification, object: nil)
            center.addObserver(self, selector: #selector(deactivate), name: UIScene.willDeactivateNotification, object: nil)
            center.addObserver(self, selector: #selector(deactivate), name: UIScene.didDisconnectNotification, object: nil)
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes where scene.activationState == .foregroundActive {
                attach(scene)
            }
        } else {
            center.removeObserver(self)
            for link in links.values { link.isEnabled = false }
            links.removeAll()
        }
    }

    @objc private func activate(_ note: Notification) {
        if let scene = note.object as? UIWindowScene { attach(scene) }
    }

    @objc private func deactivate(_ note: Notification) {
        guard let scene = note.object as? UIWindowScene else { return }
        links.removeValue(forKey: ObjectIdentifier(scene))?.isEnabled = false
    }

    private func attach(_ scene: UIWindowScene) {
        let id = ObjectIdentifier(scene)
        let link = links[id] ?? UIUpdateLink(windowScene: scene)
        link.preferredFrameRateRange = MioMotionDisplay.range(scene.screen.maximumFramesPerSecond)
        link.isEnabled = true
        links[id] = link
    }
}

/// 接管手势后才请求连续更新。触点仍同步绘制，松手时只回传一次原生统计。
final class MotionGestureRate: NSObject {
    struct Sample: Encodable {
        let maximum, updates, touches: Int
    }

    private var release: (() -> Void)?
    private var maximum = 0
    private var firstUpdate = 0.0, lastUpdate = 0.0
    private var firstTouch = 0.0, lastTouch = 0.0
    private var lastMovement = 0.0
    private var updates = 0, touches = 0
    private var preference: Bool?
    private(set) var continuous = false
    var active: Bool { release != nil }

    var sample: Sample? {
        let elapsed = lastUpdate - firstUpdate, input = lastTouch - firstTouch
        guard updates > 1, touches > 1, elapsed >= 0.2, input >= 0.2 else { return nil }
        return Sample(maximum: maximum, updates: Int((Double(updates - 1) / elapsed).rounded()),
                      touches: Int((Double(touches - 1) / input).rounded()))
    }

    func moved(in view: UIView?, at time: Double, preferHigh: Bool? = nil, measure: Bool = false) {
        let high = preferHigh ?? MioMotionDisplay.highRate
        guard let view = view, view.window != nil else { return }
        let now = CACurrentMediaTime()
        if active && (continuous != high || now - lastMovement > 0.16) { stop() }
        if !high {
            // 只被动观测手势本来就会触发的更新，旧版系统不为统计另开显示时钟。
            guard #available(iOS 18.0, *), measure else { return }
        }
        if !active {
            preference = preferHigh
            continuous = high
            maximum = MioMotionDisplay.maximum(view)
            firstTouch = time
            updates = 0
            touches = 0
            if #available(iOS 18.0, *) {
                // UIKit 要求先注册 action，再开启持续更新。
                let link = UIUpdateLink(view: view) { [weak self] _, _ in self?.tick() }
                if high {
                    link.preferredFrameRateRange = MioMotionDisplay.range(maximum, preferHigh: preferHigh)
                    link.requiresContinuousUpdates = true
                }
                release = { link.isEnabled = false }
                link.isEnabled = true
            } else {
                let link = CADisplayLink(target: self, selector: #selector(tick))
                release = { link.invalidate() }
                MioMotionDisplay.schedule(link, in: view, preferHigh: preferHigh)
            }
        }
        lastTouch = time
        lastMovement = now
        touches += 1
    }

    @objc private func tick() {
        let now = CACurrentMediaTime()
        if continuous != (preference ?? MioMotionDisplay.highRate) || now - lastMovement > 0.16 {
            // 手指停住后保留最近这段拖动的数据，继续移动再重新计时。
            release?()
            release = nil
            continuous = false
            return
        }
        if updates == 0 { firstUpdate = now }
        lastUpdate = now
        updates += 1
    }

    func stop() {
        release?()
        release = nil
        continuous = false
        updates = 0
        touches = 0
    }
}
