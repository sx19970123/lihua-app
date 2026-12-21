import UIKit

/// 计划解码时已核对五个分量。跟手期间只改局部数值，避免每次触摸改写数组触发复制。
struct MotionPose {
    var x, y, degrees, scaleX, scaleY: Double

    init(_ values: [Double]) {
        x = values[0]
        y = values[1]
        degrees = values[2]
        scaleX = values[3]
        scaleY = values[4]
    }

    var transform: CATransform3D {
        let moved = CATransform3DMakeTranslation(x, y, 0)
        let rotated = CATransform3DRotate(moved, degrees * (.pi / 180), 0, 0, 1)
        return CATransform3DScale(rotated, scaleX, scaleY, 1)
    }
}

/// 同一组使用一个媒体时钟。每个宿主只添加自己的 key，不能暂停整层或移除系统动画。
public final class MioMotion: NSObject, CAAnimationDelegate {
    /// 只接管计划中声明的属性。并行播放的另一个任务可以拥有同一图层的其他属性。
    private struct Endpoint {
        var opacity: Float?
        var transform: CATransform3D?
        var locations: [NSNumber]?

        func apply(to layer: CALayer, from current: CALayer? = nil) {
            if let opacity = opacity {
                let value = current?.opacity ?? opacity
                // 直接写模型层会绕过 UIKit 对子视图可见性的更新，玻璃可能一直透明。
                if let view = layer.delegate as? UIView, view.layer === layer {
                    view.alpha = CGFloat(value)
                } else {
                    layer.opacity = value
                }
            }
            if let locations = locations, let gradient = layer as? CAGradientLayer {
                gradient.locations = (current as? CAGradientLayer)?.locations ?? locations
            }
            if let transform = transform { layer.transform = current?.transform ?? transform }
        }
    }

    private static var running: [String: MioMotion] = [:]
    private let id: String
    private let layers: [CALayer]
    private let done: (String) -> Void
    private var endpoints: [Endpoint] = []
    private var remaining: Int
    private let drawingClock = MotionFrameClock()
    private weak var drawingView: UIView?
    private var constant = false
    private var drawings: [(MioMotionMorph, MotionPlan.Morph)] = []
    private var clock: MotionPlan?
    private var started = 0.0
    private var key: String { "mio.motion." + id }

    private init(id: String, layers: [CALayer], done: @escaping (String) -> Void) {
        self.id = id
        self.layers = layers
        self.remaining = layers.count
        self.done = done
        super.init()
    }

    public static func play(id: String, views: [UIView], data: String, done: @escaping (String) -> Void) {
        onMain {
            guard running[id] == nil, !views.isEmpty,
                  let plan = try? JSONDecoder().decode(MotionPlan.self, from: Data(data.utf8)),
                  plan.valid(for: views.count) else {
                done("iOS 拒绝了动画参数")
                return
            }
            var layers = views.map { $0.layer }
            var paints: [Int: MioMotionGradient] = [:]
            var drawings: [(MioMotionMorph, MotionPlan.Morph)] = []
            for (index, frame) in plan.layers.enumerated() {
                if let track = frame.morph {
                    guard let paint = MioMotionMorph.resolve(track.id, in: views[index]) else {
                        done("iOS 文字图层不可用")
                        return
                    }
                    layers[index] = paint.layer
                    drawings.append((paint, track))
                    continue
                }
                guard let points = frame.paint else { continue }
                guard let key = points.id, let paint = MioMotionGradient.resolve(key, in: views[index]) else {
                    done("iOS 渐变图层不可用")
                    return
                }
                layers[index] = paint.layer
                paints[index] = paint
            }
            guard Set(layers.map(ObjectIdentifier.init)).count == layers.count else {
                done("iOS 拒绝了动画参数或重复的图层")
                return
            }
            let run = MioMotion(id: id, layers: layers, done: done)
            run.drawings = drawings
            running[id] = run
            run.start(plan, paints: paints, views: views)
        }
    }

    public static func stop(id: String) {
        onMain { running[id]?.end("已停止") }
    }

    private func start(_ plan: MotionPlan, paints: [Int: MioMotionGradient], views: [UIView]) {
        let duration = plan.duration / 1000
        let endsAtStart = plan.yoyo && plan.rounds.isMultiple(of: 2)
        let now = CACurrentMediaTime()
        // 整组只给程序绘制内容开一个显示时钟，其余图层继续使用 Core Animation。
        if !drawings.isEmpty {
            started = now
            clock = plan
            drawingView = views.first
            constant = drawings.allSatisfy { $0.1.value?.constant != false && $0.1.blur?.constant != false }
            guard draw(at: plan.offset, final: false) else { end("iOS 文字绘制失败"); return }
        }
        Self.withoutActions {
            for (index, frames) in plan.layers.enumerated() {
                if frames.morph != nil {
                    endpoints.append(Endpoint())
                    continue
                }
                let layer = layers[index]
                var animations = [CAAnimation]()
                var endpoint = Endpoint()
                if let alpha = frames.opacity {
                    let values = alpha.values.map { NSNumber(value: $0[0]) }
                    animations.append(alpha.animation("opacity", values, duration))
                    endpoint.opacity = (endsAtStart ? values[0] : values[values.count - 1]).floatValue
                }
                if let axes = frames.transform {
                    let values = axes.values.map { NSValue(caTransform3D: MotionPose($0).transform) }
                    animations.append(axes.animation("transform", values, duration))
                    endpoint.transform = (endsAtStart ? values[0] : values[values.count - 1]).caTransform3DValue
                }
                if let track = frames.paint, let paint = paints[index] {
                    let values = track.values.map { paint.locations($0[0]) }
                    animations.append(track.animation("locations", values, duration))
                    endpoint.locations = endsAtStart ? values[0] : values[values.count - 1]
                }
                endpoints.append(endpoint)
                endpoint.apply(to: layer)
                let group = CAAnimationGroup()
                if #available(iOS 15.0, *), plan.preferHighFrameRate ?? MioMotionDisplay.highRate {
                    group.preferredFrameRateRange = MioMotionDisplay.range(MioMotionDisplay.maximum(views[index]),
                                                                          preferHigh: plan.preferHighFrameRate)
                }
                group.animations = animations
                group.duration = duration
                group.beginTime = layer.convertTime(now, from: nil) - plan.offset / 1000
                group.autoreverses = plan.yoyo
                if plan.rounds == 0 {
                    group.repeatCount = .infinity
                } else {
                    group.repeatDuration = duration * Double(plan.rounds)
                    // Vapor 可能在布局时把起始变换写回模型层。保留末帧，直到整组原子交接。
                    group.fillMode = .forwards
                    group.isRemovedOnCompletion = false
                }
                group.delegate = self
                layer.add(group, forKey: key)
            }
        }
    }

    /// 轨道存放原始正向时间，按播放方向和往返轮次映射一次即可。
    private func draw(at time: Double, final: Bool) -> Bool {
        guard let plan = clock else { return false }
        let period = plan.duration
        let phase = time.truncatingRemainder(dividingBy: period)
        let returning = plan.yoyo && time.truncatingRemainder(dividingBy: 2 * period) >= period
        var position = phase
        var delay = period - phase
        if final {
            position = plan.yoyo && plan.rounds.isMultiple(of: 2) ? 0 : period
        } else if returning {
            position = period - position
        }
        for (paint, track) in drawings {
            let t = track.reverse ? period - position : position
            guard paint.draw(track.value?.sample(t), track.blur?.sample(t)) else { return false }
            if delay > 0 {
                let reverse = returning != track.reverse
                if let value = track.value { delay = min(delay, value.delay(t, reverse: reverse)) }
                if let blur = track.blur { delay = min(delay, blur.delay(t, reverse: reverse)) }
            }
        }
        if !final {
            if constant { delay = plan.rounds == 0 ? .infinity : period * Double(plan.rounds) - time }
            drawingClock.start(after: delay, target: self, selector: #selector(display),
                               in: drawingView, preferHigh: plan.preferHighFrameRate)
        }
        return true
    }

    @objc private func display(_ driver: CADisplayLink) {
        guard drawingClock.link === driver, let plan = clock else { return }
        let time = plan.offset + max(0, driver.targetTimestamp - started) * 1000
        let final = plan.rounds > 0 && time >= plan.duration * Double(plan.rounds)
        guard draw(at: time, final: final) else { end("iOS 文字绘制失败"); return }
        if final {
            drawingClock.stop()
            remaining -= drawings.count
            if remaining == 0 { end("") }
        }
    }

    public func animationDidStop(_ animation: CAAnimation, finished: Bool) {
        guard Self.running[id] === self else { return }
        remaining -= 1
        if !finished || remaining == 0 { end(finished ? "" : "iOS 图层动画被中断") }
    }

    private func end(_ error: String) {
        guard Self.running[id] === self else { return }
        Self.running.removeValue(forKey: id)
        drawingClock.stop()
        clock = nil
        drawings.removeAll()
        Self.withoutActions {
            for (layer, endpoint) in zip(layers, endpoints) {
                if error.isEmpty {
                    endpoint.apply(to: layer)
                } else if layer.animation(forKey: key) != nil, let current = layer.presentation() {
                    // 中断只冻结当前画面，不抢先落到终点。
                    endpoint.apply(to: layer, from: current)
                }
                layer.removeAnimation(forKey: key)
            }
        }
        done(error)
    }

    static func withoutActions(_ work: () -> Void) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        work()
        CATransaction.commit()
    }

    static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}

private struct MotionPlan: Decodable {
    let preferHighFrameRate: Bool?
    let duration: Double
    let rounds: Int   // 0 表示无限循环，往返时每个方向各算一轮。
    let yoyo: Bool
    let offset: Double
    let layers: [Layer]

    struct Layer: Decodable {
        let morph: Morph?
        let opacity: Points?
        let transform: Points?
        let paint: Points?
    }

    struct Morph: Decodable {
        let id: String
        let reverse: Bool
        let value, blur: MotionSceneTrack?

        func valid(_ duration: Double) -> Bool {
            let tracks = [value, blur].compactMap { $0 }
            return !id.isEmpty && !tracks.isEmpty && tracks.allSatisfy {
                $0.duration == duration && $0.direction == 1 && $0.position == 0
            }
        }
    }

    struct Points: Decodable {
        let id: String?
        let times: [Double]
        let values: [[Double]]
        let curves: [[Float]]

        func valid(_ width: Int) -> Bool {
            guard (2...600).contains(times.count), times.first == 0, times.last == 1,
                  times.count == values.count, curves.count + 1 == times.count,
                  zip(times, times.dropFirst()).allSatisfy({ $0 < $1 }),
                  values.allSatisfy({ $0.count == width }) else { return false }
            return curves.allSatisfy { $0.count == 4 && (0...1).contains($0[0]) && (0...1).contains($0[2]) }
        }

        func animation(_ key: String, _ values: [Any], _ duration: Double) -> CAKeyframeAnimation {
            let track = CAKeyframeAnimation(keyPath: key)
            track.duration = duration
            track.values = values
            track.keyTimes = times.map { NSNumber(value: $0) }
            track.timingFunctions = curves.map { CAMediaTimingFunction(controlPoints: $0[0], $0[1], $0[2], $0[3]) }
            return track
        }
    }

    func valid(for count: Int) -> Bool {
        guard duration > 0, rounds >= 0, offset >= 0,
              rounds == 0 || offset < duration * Double(rounds), layers.count == count else { return false }
        return layers.allSatisfy { layer in
            if let morph = layer.morph {
                return layer.opacity == nil && layer.transform == nil && layer.paint == nil && morph.valid(duration)
            }
            if let paint = layer.paint {
                return layer.opacity == nil && layer.transform == nil && paint.valid(1) &&
                    paint.values.allSatisfy { (0...1).contains($0[0]) } &&
                    paint.curves.allSatisfy { (0...1).contains($0[1]) && (0...1).contains($0[3]) }
            }
            return (layer.opacity != nil || layer.transform != nil) &&
                layer.opacity?.valid(1) != false && layer.transform?.valid(5) != false
        }
    }
}
