import UIKit
import UIKit.UIGestureRecognizerSubclass

/// 手指在屏幕上时直接在触摸回调中联动图层。只有松手后仍需滑行或吸附才使用显示时钟。
public final class MioMotionDrag: NSObject {
    private static var instances: [String: MioMotionDrag] = [:]
    private static var input: ((String, String, NSNumber, NSNumber) -> Void)?
    private let id: String
    private let plan: MotionDragPlan
    private let targets: [CALayer]
    private let pan: MotionPan
    private var link: CADisplayLink?
    private let rate = MotionGestureRate()
    private var motion: MotionDragPlan.Release?
    private var position: Double
    private var last: Double
    private var initial: Double
    private var base = 0.0
    private var dragging = false
    private var revision = 0

    public static func listen(input: @escaping (String, String, NSNumber, NSNumber) -> Void) {
        MioMotion.onMain { self.input = input }
    }

    public static func attach(id: String, host: UIView, views: [UIView], data: String) -> Bool {
        guard let plan = try? JSONDecoder().decode(MotionDragPlan.self, from: Data(data.utf8)),
              Set(views.map(ObjectIdentifier.init)).count == views.count,
              plan.valid(for: views.count) else { return false }
        MioMotion.onMain {
            instances[id]?.dispose()
            instances[id] = MioMotionDrag(id: id, host: host, views: views, plan: plan)
        }
        return true
    }

    public static func set(id: String, value: NSNumber) {
        MioMotion.onMain {
            guard let item = instances[id], value.doubleValue.isFinite else { return }
            item.interrupt()
            item.pan.isEnabled = false
            item.pan.isEnabled = true
            item.paint(item.plan.snapped(value.doubleValue), notify: false)
        }
    }

    public static func detach(id: String) -> NSNumber? {
        // 桥接在主线程同步调用。其它线程只能提交清理，避免同步等待主线程。
        guard Thread.isMainThread else {
            DispatchQueue.main.async { instances.removeValue(forKey: id)?.dispose() }
            return nil
        }
        guard let item = instances.removeValue(forKey: id) else { return nil }
        item.dispose()
        return NSNumber(value: item.position)
    }

    init(id: String, host: UIView, views: [UIView], plan: MotionDragPlan) {
        self.id = id
        self.plan = plan
        targets = views.map { $0.layer }
        position = plan.initial
        initial = position
        last = position
        pan = MotionPan(horizontal: plan.axis == "x")
        super.init()
        pan.handler = self
        host.addGestureRecognizer(pan)
        paint(position, notify: false, force: true)
    }

    private func notify(_ phase: String, _ speed: Double = 0) {
        Self.input?(id, phase, NSNumber(value: last), NSNumber(value: speed))
    }

    private func paint(_ next: Double, notify changes: Bool = true, force: Bool = false) {
        guard force || next != position else { return }
        position = next
        let ratio = (next - plan.min) / (plan.max - plan.min)
        MioMotion.withoutActions {
            for (mapping, layer) in zip(plan.layers, targets) { mapping.apply(layer, ratio) }
        }
        let value = plan.snapped(next)
        if value != last {
            last = value
            if changes && plan.changes { notify("change") }
        }
    }

    /// 重新按下要立即截停滑行，在当前可见位置抓取。普通按下等待方向确定。
    func contact() -> Bool {
        let moving = link != nil
        interrupt()
        initial = position
        base = plan.grabbed(initial)
        if moving { begin() }
        return moving
    }

    func begin() {
        guard !dragging else { return }
        dragging = true
        notify("start")
    }

    func move(_ delta: Double, at time: Double = CACurrentMediaTime()) {
        guard dragging else { return }
        rate.moved(in: pan.view, at: time, preferHigh: plan.preferHighFrameRate)
        paint(plan.stretch(base + delta))
    }

    func lift(_ velocity: Double) {
        guard dragging else { return }
        rate.stop()
        dragging = false
        let release = plan.release(position, velocity: velocity, at: CACurrentMediaTime())
        let ticket = revision
        notify("release", velocity)
        // 业务回调可能立即改值、重绑或销毁。此时不能再为旧手势创建显示时钟。
        guard revision == ticket else { return }
        guard position != release.to else { notify("complete"); return }
        motion = release
        let clock = CADisplayLink(target: self, selector: #selector(frame))
        link = clock
        MioMotionDisplay.schedule(clock, in: pan.view, preferHigh: plan.preferHighFrameRate)
    }

    @objc private func frame(_ clock: CADisplayLink) {
        guard clock === link, let release = motion else { return }
        let now = clock.targetTimestamp
        let complete = now >= release.start + release.duration
        paint(complete ? release.to : release.sample(now))
        if complete && clock === link {
            interrupt()
            notify("complete")
        }
    }

    func cancel() {
        guard dragging else { return }
        interrupt()
        paint(plan.snapped(initial), notify: false)
        notify("cancel")
    }

    private func interrupt() {
        revision &+= 1
        rate.stop()
        link?.invalidate()
        link = nil
        motion = nil
        dragging = false
    }

    func dispose() {
        interrupt()
        pan.handler = nil
        pan.view?.removeGestureRecognizer(pan)
    }
}

private final class MotionPan: UIGestureRecognizer {
    weak var handler: MioMotionDrag?
    private let horizontal: Bool
    private weak var finger: UITouch?
    private var origin = CGPoint.zero
    private var previous = 0.0
    private var stamp = 0.0
    private var speed = 0.0

    init(horizontal: Bool) {
        self.horizontal = horizontal
        super.init(target: nil, action: nil)
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard finger == nil, let touch = touches.first else { return }
        finger = touch
        origin = touch.location(in: nil)
        speed = 0
        previous = 0
        stamp = touch.timestamp
        if handler?.contact() == true { state = .began }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let touch = finger, touches.contains(touch) else { return }
        let point = touch.location(in: nil)
        let dx = point.x - origin.x, dy = point.y - origin.y
        let delta = horizontal ? dx : dy
        if state == .possible {
            guard max(abs(dx), abs(dy)) >= 4 else { return }
            guard abs(delta) >= abs(horizontal ? dy : dx) else { state = .failed; return }
            state = .began
            handler?.begin()
        } else {
            state = .changed
        }
        if touch.timestamp > stamp { speed = (delta - previous) / (touch.timestamp - stamp) }
        stamp = touch.timestamp
        previous = delta
        handler?.move(delta, at: touch.timestamp)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let touch = finger, touches.contains(touch) else { return }
        guard state != .possible else { state = .failed; return }
        handler?.lift(touch.timestamp - stamp > 0.08 ? 0 : speed)
        state = .ended
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        handler?.cancel()
        state = state == .possible ? .failed : .cancelled
    }

    override func reset() {
        handler?.cancel()
        finger = nil
        super.reset()
    }
}
