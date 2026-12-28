import UIKit

/// 宿主视图负责变换。颜色与滚动由编译到本地的 UniElement 写入，避免依赖容器内部视图层级。
public final class MioMotionTargets {
    public private(set) var views: [UIView]
    private struct Scroll {
        let index: Int
        let write: (Bool, NSNumber) -> Void
        var left, top: Double?
    }
    private var scroll: [Scroll] = []
    private struct Color {
        let index: Int
        let write: (String, String) -> Void
        var text, background: UInt32?
    }
    private var colors: [Color] = []

    public init(_ views: [UIView] = []) { self.views = views }

    public func append(view: UIView, style: ((String, String) -> Void)? = nil, scroll write: ((Bool, NSNumber) -> Void)? = nil) {
        if let style { colors.append(Color(index: views.count, write: style)) }
        if let write { scroll.append(Scroll(index: views.count, write: write)) }
        views.append(view)
    }

    func accepts(_ plan: MotionScenePlan) -> Bool {
        guard views.count == plan.frames.count, Set(views.map(ObjectIdentifier.init)).count == views.count else { return false }
        for (i, frame) in plan.frames.enumerated() where frame.scrollLeft != nil || frame.scrollTop != nil {
            guard scroll.contains(where: { $0.index == i }) else { return false }
        }
        colors.removeAll { plan.frames[$0.index].color == nil && plan.frames[$0.index].backgroundColor == nil }
        // 每个宿主最多登记一个写入器。过滤后数量一致即可，避免逐标签重复查找。
        var required = 0
        for frame in plan.frames where frame.color != nil || frame.backgroundColor != nil { required += 1 }
        return colors.count == required
    }

    private func rgba(_ value: UInt32) -> String {
        "rgba(\(value >> 24),\((value >> 16) & 255),\((value >> 8) & 255),\(Double(value & 255) / 255))"
    }

    // 只在指令变化时写入，保留手动滚动和惯性。调用框架前先结束 Swift 数组的独占访问。
    func paintStyles(_ plan: MotionScenePlan) {
        for i in colors.indices {
            let frame = plan.frames[colors[i].index]
            if let text = frame.color, text != colors[i].text {
                colors[i].text = text
                colors[i].write("color", rgba(text))
            }
            if let background = frame.backgroundColor, background != colors[i].background {
                colors[i].background = background
                colors[i].write("background-color", rgba(background))
            }
        }
        for i in scroll.indices {
            let frame = plan.frames[scroll[i].index]
            if let left = frame.scrollLeft, left != scroll[i].left {
                scroll[i].left = left
                scroll[i].write(true, NSNumber(value: left))
            }
            if let top = frame.scrollTop, top != scroll[i].top {
                scroll[i].top = top
                scroll[i].write(false, NSNumber(value: top))
            }
        }
    }
}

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

    private struct FrameStats: Encodable {
        var intervals = 0
        var elapsedMs = 0.0
        var longestMs = 0.0
    }

    private struct Report: Encodable {
        let revision: Int
        let positions: [Double]
        let followPosition: Double?
        let events: [MotionScenePlan.Event]
        let frameStats: FrameStats?
        let presentation: [Presentation?]?
        let error: String?
    }

    private static var instances: [String: MioMotionScene] = [:]
    private static var input: ((String, String) -> Void)?
    private let id: String
    private let plan: MotionScenePlan
    private let targets: MioMotionTargets
    private var views: [UIView] { targets.views }
    private var mounted: [Bool]
    private let clock = MotionFrameClock()
    private var holdUntil = 0.0
    private var revision = 0
    private var started = 0.0
    private var previousFrame = 0.0
    private var stats = FrameStats()
    private var tracks = [MotionSceneTrack]()
    private var positions, next, values: [Double]
    private var events: [MotionScenePlan.Event]

    public static func listen(input: @escaping (String, String) -> Void) {
        MioMotion.onMain { self.input = input }
    }

    public static func attach(id: String, targets: MioMotionTargets, data: String) -> Bool {
        guard Thread.isMainThread, instances[id] == nil, data.utf8.count <= 1024 * 1024,
              let plan = try? JSONDecoder().decode(MotionScenePlan.self, from: Data(data.utf8)),
              (try? plan.evaluate(plan.inputs)) != nil, targets.accepts(plan)
        else { return false }
        let scene = MioMotionScene(id, targets, plan)
        if let source = plan.follow {
            guard let px = MioMotionFollow.link(source.id, scene) else { return false }
            scene.values[source.index] = px
            guard (try? plan.evaluate(scene.values)) != nil else { return false }
            scene.events = plan.events
        }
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
        MioMotion.onMain {
            guard let scene = instances.removeValue(forKey: id) else { return }
            scene.idle()
            if let source = scene.plan.follow { MioMotionFollow.unlink(source.id, scene) }
        }
    }

    private init(_ id: String, _ targets: MioMotionTargets, _ plan: MotionScenePlan) {
        self.id = id
        self.plan = plan
        self.targets = targets
        mounted = targets.views.map { $0.window != nil }
        events = plan.events
        values = plan.inputs
        positions = Array(repeating: 0, count: values.count)
        next = positions
        super.init()
    }

    private func idle() {
        clock.stop()
        holdUntil = 0
    }

    /// 确认主轴后先停在最后显示帧，脚本即使尚未响应也不会让旧吸附继续移动。
    func captureAxis() { idle() }

    private func schedule(_ elapsed: Double) {
        var delay = Double.infinity
        for i in tracks.indices where tracks[i].direction != 0 {
            let track = tracks[i]
            let reverse = track.direction < 0
            let t = positions[i], end = reverse ? 0 : track.duration
            if t == end { continue }
            delay = plan.measureFrameIntervals ? 0 : min(delay, abs(end - t), track.delay(t, reverse: reverse))
            if delay <= 0 { break }
        }
        holdUntil = delay.isFinite && delay >= 16 ? elapsed + delay : 0
        clock.start(after: delay, target: self, selector: #selector(display), in: views.first, preferHigh: plan.preferHighFrameRate)
    }

    private func currentPositions() -> [Double] {
        guard holdUntil > 0 else { return positions }
        let elapsed = min(holdUntil, max(0, CACurrentMediaTime() - started) * 1000)
        return tracks.map { min($0.duration, max(0, $0.position + Double($0.direction) * elapsed)) }
    }

    private func report(presentation: Bool = false, error: String? = nil, finished: Bool = false) -> String {
        let frame = Report(revision: revision, positions: currentPositions(),
                           followPosition: plan.follow.map { values[$0.index] }, events: events,
                           frameStats: finished && stats.intervals > 0 ? stats : nil,
                           presentation: presentation ? views.map { Presentation($0.layer) } : nil, error: error)
        guard let data = try? JSONEncoder().encode(frame) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    private func start(_ command: Command) -> Bool {
        let tracks = command.tracks
        for i in tracks.indices {
            next[i] = tracks[i].position
            if i == plan.follow?.index {
                guard tracks[i].direction == 0 else { return false }
                continue
            }
            values[i] = tracks[i].sample(next[i])
        }
        guard (try? plan.evaluate(values)) != nil, paint() else { return false }
        revision = command.revision
        self.tracks = tracks
        swap(&next, &positions)
        for i in events.indices { events[i] = plan.events[i] }
        started = CACurrentMediaTime()
        previousFrame = 0
        stats = FrameStats()
        schedule(0)
        return true
    }

    // 手指可以停在阈值之间。推入时与把手同步提交，吸附时另由原有显示时钟推进时间轨道。
    func follow(_ position: Double) {
        guard let source = plan.follow, position != values[source.index] else { return }
        values[source.index] = position
        guard (try? plan.evaluate(values)) != nil, paint() else {
            idle()
            MioMotionFollow.unlink(source.id, self)
            Self.input?(id, report(error: "跟手联动目标已失效"))
            return
        }
        if events != plan.events {
            events = plan.events
            Self.input?(id, report())
        }
    }

    @objc private func display(_ driver: CADisplayLink) {
        guard clock.link === driver else { return }
        // 只统计本轮真实回调间隔，不另开时钟。随整组到站消息一起上报。
        if plan.measureFrameIntervals {
            let now = CACurrentMediaTime()
            if previousFrame > 0 {
                let interval = (now - previousFrame) * 1000
                stats.intervals += 1
                stats.elapsedMs += interval
                stats.longestMs = max(stats.longestMs, interval)
            }
            previousFrame = now
        }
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
            if i == plan.follow?.index { continue }
            let track = tracks[i]
            let t = track.position + Double(track.direction) * elapsed
            next[i] = min(track.duration, max(0, t))
            if next[i] != positions[i] { values[i] = track.sample(next[i]) }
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
        schedule(elapsed)
        if notify { Self.input?(id, report(finished: !running)) }
    }

    static func emit(_ id: String, _ data: String) {
        input?(id, data)
    }

    private func paint() -> Bool { Self.paint(plan, targets) }

    static func paint(_ plan: MotionScenePlan, _ targets: MioMotionTargets) -> Bool {
        let views = targets.views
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
            targets.paintStyles(plan)
        }
        return true
    }
}
