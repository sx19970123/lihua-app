import UIKit

/// 单把手受控跟手。连续位置不经过桥接，换档、越界、方向让位及松手时交回控件。
public final class MioMotionFollow: NSObject, MotionContactHandler {
    private struct Plan: Decodable {
        let revision: Int
        let axis: String
        let length, position, step, slop, inset: Double
        let stretch: Double?
        let flipped: Bool?

        var valid: Bool {
            (axis == "x" || axis == "y") && length > 0 && step > 0 && inset > 0 && slop >= 0 &&
                [length, position, step, slop, inset, stretch ?? 0, length / step].allSatisfy(\.isFinite)
        }
    }

    private struct Sample: Encodable {
        let revision: Int
        let phase: String
        let raw, position, length, speed, age: Double
    }

    private static var instances: [String: MioMotionFollow] = [:]
    private let id: String
    private var plan: Plan
    private let thumb, fill: UIView
    private let recognizer = MotionContact()
    private var tracking = false, held = false, dragging = false
    private var size = 0.0, base = 0.0, position = 0.0, raw = 0.0
    private var start = 0.0, side = 0.0, previous = 0.0, speed = 0.0, stamp = 0.0, tick = 0.0
    private var horizontal: Bool { plan.axis == "x" }

    public static func attach(id: String, host: UIView, views: [UIView], data: String) -> Bool {
        guard Thread.isMainThread, instances[id] == nil, views.count == 2, views[0] !== views[1],
              host !== views[0], host !== views[1], data.utf8.count <= 4096,
              let plan = try? JSONDecoder().decode(Plan.self, from: Data(data.utf8)), plan.valid else { return false }
        let driver = MioMotionFollow(id, plan, views)
        instances[id] = driver
        host.addGestureRecognizer(driver.recognizer)
        driver.paint(plan.position)
        return true
    }

    public static func sync(id: String, data: String) -> Bool {
        guard Thread.isMainThread, let item = instances[id], data.utf8.count <= 4096,
              let next = try? JSONDecoder().decode(Plan.self, from: Data(data.utf8)), next.valid,
              next.axis == item.plan.axis else { return false }
        if next.revision < item.plan.revision { return true }
        if item.tracking && next.revision == item.plan.revision {
            if abs(next.length - item.size) > 0.5 {
                item.plan = next
                item.size = next.length
                item.paint(next.position)
            }
            return true
        }
        if item.tracking {
            item.tracking = false
            item.recognizer.isEnabled = false
            item.recognizer.isEnabled = true
        }
        item.plan = next
        item.size = next.length
        item.paint(next.position)
        return true
    }

    public static func detach(id: String) {
        MioMotion.onMain {
            guard let item = instances.removeValue(forKey: id) else { return }
            item.tracking = false
            item.recognizer.detach()
        }
    }

    private init(_ id: String, _ plan: Plan, _ views: [UIView]) {
        self.id = id
        self.plan = plan
        thumb = views[0]
        fill = views[1]
        size = plan.length
        super.init()
        recognizer.handler = self
    }

    private func send(_ phase: String, _ time: Double) {
        let sample = Sample(revision: plan.revision, phase: phase, raw: raw, position: position, length: size,
                            speed: speed, age: max(0, (time - stamp) * 1000))
        guard let data = try? JSONEncoder().encode(sample) else { return }
        MioMotionScene.emit(id, String(decoding: data, as: UTF8.self))
    }

    private func paint(_ px: Double) {
        position = min(size, max(0, px))
        let reversed = plan.flipped == true
        let offset = reversed ? position : position - size
        let steps = plan.length / plan.step
        let value = (reversed ? 1 - position / size : position / size) * steps
        tick = floor(value + min(1e-9, 2 * Double.ulpOfOne * steps) + 0.5)
        MioMotion.withoutActions {
            thumb.layer.transform = CATransform3DMakeTranslation(horizontal ? position : 0, horizontal ? 0 : position, 0)
            // Vapor 在按压和回位时反复更新裁切层尺寸，会重置跟随其布局的 transform。
            // 只平移专用容器里的填充子层，外层布局和读数继续由控件管理。
            fill.layer.sublayerTransform = CATransform3DMakeTranslation(horizontal ? offset : 0, horizontal ? 0 : offset, 0)
        }
    }

    func contact(_ point: CGPoint, at time: Double) -> MotionClaim {
        guard let host = recognizer.view else { return .yield }
        let local = host.convert(point, from: nil)
        let length = (horizontal ? host.bounds.width : host.bounds.height) - plan.inset
        if length <= 0 { send("unavailable", time); return .yield }
        if abs(length - size) > 0.5 {
            let ratio = position / size
            size = length
            paint(ratio * size)
        }
        let distance = (horizontal ? local.x : local.y) - plan.inset / 2
        let cross = horizontal ? local.y - host.bounds.midY : local.x - host.bounds.midX
        start = horizontal ? local.x : local.y
        side = horizontal ? local.y : local.x
        previous = 0
        speed = 0
        stamp = time
        base = position + (plan.stretch ?? 0)
        held = abs(distance - base) <= plan.inset / 2 && abs(cross) <= plan.inset / 2
        raw = held ? base : distance
        dragging = false
        tracking = true
        if held { send("hold", time) }
        return .pending
    }

    func move(_ point: CGPoint, at time: Double) -> MotionClaim {
        guard tracking, let host = recognizer.view else { return .yield }
        let local = host.convert(point, from: nil)
        let main = (horizontal ? local.x : local.y) - start
        let cross = (horizontal ? local.y : local.x) - side
        let dt = (time - stamp) * 1000, delta = main - previous
        if abs(delta) >= 1 && dt >= 5 {
            let velocity = delta / dt
            let keep = dt > 90 || speed * velocity <= 0 ? 0 : pow(0.7, dt / 16)
            speed = speed * keep + velocity * (1 - keep)
            previous = main
            stamp = time
        } else if abs(delta) >= 1 && delta * speed < 0 { speed = 0 }
        let first = !dragging
        if first {
            if max(abs(main), abs(cross)) <= plan.slop { return .pending }
            if !held || abs(cross) >= abs(main) {
                tracking = false
                if held { send("yield", time) }
                return .yield
            }
            dragging = true
        }
        let old = tick, outside = raw != position, edge = position == 0 || position == size
        raw = base + main
        paint(raw)
        if first || old != tick || outside || raw != position || edge != (position == 0 || position == size) {
            send("move", time)
        }
        return .accept
    }

    func end(at time: Double, cancelled: Bool) {
        guard tracking else { return }
        tracking = false
        if held { send(cancelled ? "cancel" : "release", time) }
        else if !cancelled { send("tap", time) }
    }
}
