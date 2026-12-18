import UIKit

/// 一个联动组只有一个显示时钟。声明、轨道和事件之间只传计划与编号，不跨桥发送逐帧数值。
public final class MioMotionScene: NSObject {
    private struct Command: Decodable {
        let revision: Int
        let tracks: [MotionSceneTrack]
    }

    private struct Presentation: Encodable {
        let transform: [CGFloat]
        let opacity: Float

        init?(_ layer: CALayer) {
            guard let shown = layer.presentation(), CATransform3DIsAffine(shown.transform) else { return nil }
            let m = CATransform3DGetAffineTransform(shown.transform)
            transform = [m.a, m.b, m.c, m.d, m.tx, m.ty]
            opacity = shown.opacity
        }
    }

    private struct Report: Encodable {
        let revision: Int
        let positions: [Double]
        let events: [Bool]
        let presentation: [Presentation?]?
        let error: String?
    }

    private static var instances: [String: MioMotionScene] = [:]
    private static var input: ((String, String) -> Void)?
    private let id: String
    private let plan: MotionScenePlan
    private let views: [UIView]
    private var mounted: [Bool]
    private var link: CADisplayLink?
    private var revision = 0
    private var started = 0.0
    private var tracks = [MotionSceneTrack]()
    private var positions, next, values: [Double]
    private var events: [Bool]

    public static func listen(input: @escaping (String, String) -> Void) {
        MioMotion.onMain { self.input = input }
    }

    public static func attach(id: String, views: [UIView], data: String) -> Bool {
        guard Thread.isMainThread, instances[id] == nil, data.utf8.count <= 1024 * 1024,
              let plan = try? JSONDecoder().decode(MotionScenePlan.self, from: Data(data.utf8)),
              views.count == plan.frames.count, Set(views.map(ObjectIdentifier.init)).count == views.count,
              (try? plan.evaluate(plan.inputs)) != nil
        else { return false }
        let scene = MioMotionScene(id, views, plan)
        guard scene.paint() else { return false }
        instances[id] = scene
        return true
    }

    public static func update(id: String, data: String) -> Bool {
        guard Thread.isMainThread, let scene = instances[id], data.utf8.count <= 1024 * 1024,
              let command = try? JSONDecoder().decode(Command.self, from: Data(data.utf8)),
              command.revision > scene.revision, command.tracks.count == scene.values.count
        else { return false }
        return scene.start(command)
    }

    public static func read(id: String, presentation: Bool) -> String {
        guard Thread.isMainThread, let scene = instances[id] else { return "" }
        return scene.report(presentation: presentation)
    }

    public static func detach(id: String) {
        MioMotion.onMain { instances.removeValue(forKey: id)?.idle() }
    }

    private init(_ id: String, _ views: [UIView], _ plan: MotionScenePlan) {
        self.id = id
        self.plan = plan
        self.views = views
        mounted = views.map { $0.window != nil }
        events = plan.events
        values = plan.inputs
        positions = Array(repeating: 0, count: values.count)
        next = positions
        super.init()
    }

    private func idle() {
        link?.invalidate()
        link = nil
    }

    private func report(presentation: Bool = false, error: String? = nil) -> String {
        let frame = Report(revision: revision, positions: positions, events: events,
                           presentation: presentation ? views.map { Presentation($0.layer) } : nil, error: error)
        guard let data = try? JSONEncoder().encode(frame) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    private func start(_ command: Command) -> Bool {
        let tracks = command.tracks
        for i in tracks.indices {
            next[i] = tracks[i].position
            values[i] = tracks[i].sample(next[i])
        }
        guard (try? plan.evaluate(values)) != nil, paint() else { return false }
        revision = command.revision
        self.tracks = tracks
        swap(&next, &positions)
        for i in events.indices { events[i] = plan.events[i] }
        started = CACurrentMediaTime()
        if !tracks.contains(where: { $0.direction != 0 }) {
            idle()
        } else if link == nil {
            let driver = CADisplayLink(target: self, selector: #selector(display))
            driver.add(to: .main, forMode: .common)
            link = driver
        }
        return true
    }

    @objc private func display(_ driver: CADisplayLink) {
        guard link === driver else { return }
        for i in views.indices {
            if views[i].window != nil { mounted[i] = true }
            else if mounted[i] {
                idle()
                Self.input?(id, report(error: "联动目标节点已卸载"))
                return
            }
        }
        let elapsed = max(0, driver.targetTimestamp - started) * 1000
        var running = false
        var notify = false
        for i in tracks.indices {
            let track = tracks[i]
            let t = track.position + Double(track.direction) * elapsed
            next[i] = min(track.duration, max(0, t))
            values[i] = track.sample(next[i])
            if track.direction != 0 {
                let end = track.direction > 0 ? track.duration : 0
                if next[i] != end { running = true }
                else if positions[i] != end { notify = true }
            }
        }
        do { try plan.evaluate(values) }
        catch {
            idle()
            Self.input?(id, report(error: "联动表达式产生非有限结果"))
            return
        }
        guard paint() else {
            idle()
            Self.input?(id, report(error: "联动文字图层已卸载"))
            return
        }
        swap(&next, &positions)
        for i in events.indices where events[i] != plan.events[i] {
            events[i] = plan.events[i]
            notify = true
        }
        // 回调可重入、改目标或卸载，先完成本轮状态变更，再把控制交回调用方。
        if !running { idle() }
        if notify { Self.input?(id, report()) }
    }

    static func emit(_ id: String, _ data: String) {
        input?(id, data)
    }

    private func paint() -> Bool { Self.paint(plan, views) }

    static func paint(_ plan: MotionScenePlan, _ views: [UIView]) -> Bool {
        for i in views.indices {
            let frame = plan.frames[i]
            guard let id = frame.morph else { continue }
            guard let paint = MioMotionMorph.resolve(id, in: views[i]),
                  paint.draw(frame.value, frame.blur) else { return false }
        }
        var pose = MotionPose([0, 0, 0, 1, 1])
        MioMotion.withoutActions {
            for i in views.indices {
                let view = views[i]
                let frame = plan.frames[i]
                if let alpha = frame.opacity, view.alpha != alpha { view.alpha = alpha }
                if frame.hasTransform {
                    pose.x = frame.x
                    pose.y = frame.y
                    pose.degrees = frame.rotate
                    pose.scaleX = frame.scaleX
                    pose.scaleY = frame.scaleY
                    let transform = pose.transform
                    if !CATransform3DEqualToTransform(view.layer.transform, transform) {
                        view.layer.transform = transform
                    }
                }
            }
        }
        return true
    }
}
