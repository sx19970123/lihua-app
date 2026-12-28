import UIKit

/// 只有声明、条件翻转、松手决策和落位经过桥接。手指与收尾轨迹推进同一组本地输入。
public final class MioMotionPan: NSObject, MotionContactHandler {
    private struct Rule: Decodable {
        let test: Int?
        let x, y: Double?
        let duration: Double
        let curve: MotionSceneTrack.Curve
        let lock: Bool
    }

    private struct Plan: Decodable {
        let scene: MotionScenePlan
        let rules: [Rule]

        var valid: Bool {
            guard scene.follow == nil, scene.inputs == [0, 0, 0, 0, 0], (1...256).contains(rules.count) else { return false }
            for (index, rule) in rules.enumerated() {
                guard rule.duration.isFinite, rule.duration >= 0, rule.x != nil || rule.y != nil,
                      (rule.x ?? 0).isFinite, (rule.y ?? 0).isFinite,
                      (index == rules.count - 1) == (rule.test == nil) else { return false }
                if let id = rule.test, !scene.isCondition(id) { return false }
            }
            return true
        }
    }

    private struct Report: Encodable {
        let turn: Int
        let phase: String
        let values: [Double]
        let events: [MotionScenePlan.Event]
        let index: Int?
        let error: String?
    }

    private struct Travel {
        let start: Double
        let fromX, fromY, toX, toY: Double
        let rule: Rule
        let index: Int?
    }

    private static let restore = Rule(test: nil, x: 0, y: 0, duration: 220, curve: .bezier(0, 0, 0.58, 1), lock: false)
    private static var instances: [String: MioMotionPan] = [:]
    private let id: String
    private let plan: Plan
    private let targets: MioMotionTargets
    private let recognizer = MotionContact()
    private var mounted: [Bool]
    private var values: [Double]
    private var events: [MotionScenePlan.Event]
    private var origin = CGPoint.zero
    private var last = CGPoint.zero
    private var stamp = 0.0
    private var turn = 0
    private var dragging = false
    private var locked = false
    private var travel: Travel?
    private var link: CADisplayLink?

    public static func attach(id: String, host: UIView, targets: MioMotionTargets, data: String) -> Bool {
        guard Thread.isMainThread, instances[id] == nil, data.utf8.count <= 1024 * 1024,
              let plan = try? JSONDecoder().decode(Plan.self, from: Data(data.utf8)), plan.valid,
              (try? plan.scene.evaluate(plan.scene.inputs)) != nil, targets.accepts(plan.scene),
              MioMotionScene.paint(plan.scene, targets) else { return false }
        let pan = MioMotionPan(id, targets, plan)
        instances[id] = pan
        host.addGestureRecognizer(pan.recognizer)
        return true
    }

    public static func read(id: String) -> String {
        guard Thread.isMainThread, let pan = instances[id] else { return "" }
        return pan.report("read")
    }

    public static func detach(id: String) {
        MioMotion.onMain {
            guard let pan = instances.removeValue(forKey: id) else { return }
            pan.interrupt()
            pan.recognizer.detach()
        }
    }

    private init(_ id: String, _ targets: MioMotionTargets, _ plan: Plan) {
        self.id = id
        self.plan = plan
        self.targets = targets
        mounted = targets.views.map { $0.window != nil }
        values = plan.scene.inputs
        events = plan.scene.events
        super.init()
        recognizer.handler = self
        recognizer.preferHighRate = plan.scene.preferHighFrameRate
    }

    private func interrupt() {
        turn &+= 1
        dragging = false
        link?.invalidate()
        link = nil
        travel = nil
    }

    private func report(_ phase: String, _ index: Int? = nil, _ sample: [Double]? = nil, error: String? = nil) -> String {
        let frame = Report(turn: turn, phase: phase, values: sample ?? values, events: events, index: index, error: error)
        guard let data = try? JSONEncoder().encode(frame) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    private func fail(_ message: String) {
        interrupt()
        locked = true
        MioMotionScene.emit(id, report("cancel", error: message))
    }

    @discardableResult
    private func paint(_ x: Double, _ y: Double, _ vx: Double, _ vy: Double, _ held: Bool, silent: Bool = false) -> Bool {
        let views = targets.views
        for i in views.indices {
            if views[i].window != nil { mounted[i] = true }
            else if mounted[i] { fail("手势联动节点已卸载"); return false }
        }
        let next = [x, y, vx, vy, held ? 1.0 : 0.0]
        do { try plan.scene.evaluate(next) }
        catch { fail("手势表达式产生非有限结果"); return false }
        guard MioMotionScene.paint(plan.scene, targets) else { fail("手势文字图层已卸载"); return false }
        values = next
        let changed = events != plan.scene.events
        events = plan.scene.events
        let ticket = turn
        if changed && !silent { MioMotionScene.emit(id, report("cross")) }
        return ticket == turn
    }

    func contact(_ point: CGPoint, at time: Double) -> MotionClaim {
        guard !locked else { return .yield }
        let moving = link != nil
        interrupt()
        last = point
        origin = CGPoint(x: point.x - values[0], y: point.y - values[1])
        stamp = time
        if !moving { return .pending }
        dragging = true
        return paint(values[0], values[1], 0, 0, true) ? .accept : .yield
    }

    func move(_ point: CGPoint, at time: Double) -> MotionClaim {
        guard !locked else { return .yield }
        let dx = point.x - last.x, dy = point.y - last.y
        if !dragging && max(abs(dx), abs(dy)) < 4 { return .pending }
        if point == last { return .accept }
        dragging = true
        let rate = time > stamp ? 1 / (time - stamp) : 0
        last = point
        stamp = time
        return paint(point.x - origin.x, point.y - origin.y, dx * rate, dy * rate, true) ? .accept : .yield
    }

    func end(at time: Double, cancelled: Bool) {
        guard dragging else { return }
        dragging = false
        let x = values[0], y = values[1]
        if time - stamp > 0.08 && !paint(x, y, 0, 0, true) { return }
        var index: Int?
        if !cancelled {
            do {
                for (i, rule) in plan.rules.enumerated() {
                    if let test = rule.test, try !plan.scene.matches(test, values) { continue }
                    index = i
                    break
                }
            } catch { fail("松手表达式产生非有限结果"); return }
        }
        let rule = index.map { plan.rules[$0] } ?? Self.restore
        let sample = values
        locked = rule.lock
        let ticket = turn
        guard paint(x, y, 0, 0, false, silent: !cancelled) else { return }
        let flight = Travel(start: CACurrentMediaTime(), fromX: x, fromY: y, toX: rule.x ?? x, toY: rule.y ?? y,
                            rule: rule, index: index)
        travel = flight
        if rule.duration > 0 && (flight.toX != x || flight.toY != y) {
            let clock = CADisplayLink(target: self, selector: #selector(display))
            link = clock
            MioMotionDisplay.schedule(clock, in: recognizer.view, preferHigh: plan.scene.preferHighFrameRate)
        }
        if !cancelled { MioMotionScene.emit(id, report("release", index, sample)) }
        if ticket == turn && link == nil { finish(flight) }
    }

    private func finish(_ flight: Travel) {
        link?.invalidate()
        link = nil
        travel = nil
        guard paint(flight.toX, flight.toY, 0, 0, false, silent: true) else { return }
        MioMotionScene.emit(id, report(flight.index == nil ? "cancel" : "settled", flight.index))
    }

    @objc private func display(_ clock: CADisplayLink) {
        guard clock === link, let f = travel else { return }
        let ms = f.rule.duration
        let t = max(0, clock.targetTimestamp - f.start) * 1000 / ms
        if t >= 1 { finish(f); return }
        let dx = f.toX - f.fromX, dy = f.toY - f.fromY
        let p = f.rule.curve.at(t, ms)
        let rate = (f.rule.curve.at(min(1, t + 0.0001), ms) - p) * 10_000_000 / ms
        paint(f.fromX + dx * p, f.fromY + dy * p, dx * rate, dy * rate, false)
    }
}
