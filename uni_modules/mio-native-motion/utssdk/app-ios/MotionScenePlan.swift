import Foundation

private enum SceneError: Error {
    case invalidPlan, invalidTrack, invalidInput, nonFinite
}

/// 与 expression.ts 共用指令格式。解码时检查类型与引用，显示帧只访问数组下标。
final class MotionScenePlan: Decodable {
    enum Event: Equatable, Encodable {
        case condition(Bool)
        case step(Double)

        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            switch self {
            case .condition(let value): try container.encode(value)
            case .step(let value): try container.encode(value)
            }
        }
    }

    struct Frame {
        var x, y, rotate, scaleX, scaleY: Double
        var hasTransform = false
        var opacity: Double?
        var scrollLeft, scrollTop: Double?
        var color, backgroundColor: UInt32?
        var morph: String?
        var value, blur: Double?
    }

    private enum Property: String, Decodable {
        case x, y, rotate, scaleX, scaleY, opacity, value, blur, scrollLeft, scrollTop, color, backgroundColor
    }

    private struct Binding: Decodable {
        let key: Property
        let id: Int
        let colors: [UInt32]?

        func mixColor(_ t: Double) -> UInt32 {
            let pair = colors! // 解码后已按属性检查两个端点
            if t <= 0 { return pair[0] }
            if t >= 1 { return pair[1] }
            var value: UInt32 = 0
            for shift in stride(from: 24, through: 0, by: -8) {
                let a = Double((pair[0] >> shift) & 255)
                let b = Double((pair[1] >> shift) & 255)
                value = (value << 8) | UInt32((a + (b - a) * t).rounded())
            }
            return value
        }
    }

    private struct Layer: Decodable {
        let morph: String?
        let base: [Double]
        let bindings: [Binding]
    }

    private enum Op: String, Decodable {
        case input, constant, abs, step, map, clamp, when, add, sub, mul, div, hypot, lt, lte, gt, gte, eq, and, or

        var arity: Int {
            switch self {
            case .input, .constant, .abs, .step, .map: return 1
            case .clamp, .when: return 3
            default: return 2
            }
        }

        var isCondition: Bool {
            switch self {
            case .lt, .lte, .gt, .gte, .eq, .and, .or: return true
            default: return false
            }
        }
    }

    private struct Instruction: Decodable {
        let op: Op
        let args: [Double]
        let input, output: [Double]?
    }

    private struct Node {
        let op: Op
        let a, b, c: Int
        let literal: Double
        let input, output: [Double]
        let depth: Int

        init(_ raw: Instruction, _ code: [Node], _ count: Int) throws {
            op = raw.op
            guard raw.args.count == op.arity, raw.args.allSatisfy(\.isFinite) else { throw SceneError.invalidPlan }
            input = raw.input ?? []
            output = raw.output ?? []
            if op == .map {
                guard (2...1024).contains(input.count), input.count == output.count,
                      input.allSatisfy(\.isFinite), output.allSatisfy(\.isFinite) else { throw SceneError.invalidPlan }
                for i in 1..<input.count where input[i] <= input[i - 1] { throw SceneError.invalidPlan }
            } else if raw.input != nil || raw.output != nil {
                throw SceneError.invalidPlan
            }

            literal = raw.args[0]
            if op == .constant {
                a = 0
                b = 0
                c = 0
                depth = 1
                return
            }
            let ids = try raw.args.map { arg -> Int in
                guard let id = Int(exactly: arg), id >= 0 else { throw SceneError.invalidPlan }
                return id
            }
            a = ids[0]
            b = ids.count > 1 ? ids[1] : 0
            c = ids.count > 2 ? ids[2] : 0
            if op == .input {
                guard a < count else { throw SceneError.invalidPlan }
                depth = 1
                return
            }
            // 只能读更早声明的指令，禁止前向引用和环。深度上限也保护惰性求值的调用栈。
            var height = 1
            for (i, id) in ids.enumerated() {
                let logical = op == .and || op == .or || (op == .when && i == 0)
                guard id < code.count, code[id].op.isCondition == logical else { throw SceneError.invalidPlan }
                height = max(height, code[id].depth + 1)
            }
            guard height <= 128 else { throw SceneError.invalidPlan }
            if op == .clamp {
                guard code[b].op == .constant, code[c].op == .constant,
                      code[b].literal <= code[c].literal else { throw SceneError.invalidPlan }
            }
            depth = height
        }

        func mapped(_ x: Double) -> Double {
            if x <= input[0] { return output[0] }
            var lo = 0, hi = input.count - 1
            if x >= input[hi] { return output[hi] }
            while lo + 1 < hi {
                let mid = (lo + hi) / 2
                if x >= input[mid] { lo = mid } else { hi = mid }
            }
            let t = (x - input[lo]) / (input[hi] - input[lo])
            return output[lo] + (output[hi] - output[lo]) * t
        }
    }

    struct Follow: Decodable {
        let id: String
        let index: Int
    }

    private struct Payload: Decodable {
        let version: Int
        let follow: Follow?
        let preferHighFrameRate: Bool?
        let measureFrameIntervals: Bool?
        let inputs: [Double]
        let code: [Instruction]
        let layers: [Layer]
        let events: [Int]
    }

    let inputs: [Double]
    let follow: Follow?
    let preferHighFrameRate: Bool?
    let measureFrameIntervals: Bool
    private(set) var frames: [Frame] = []
    private(set) var events: [Event]
    private let code: [Node]
    private let layers: [Layer]
    private let conditions: [Int]
    private var results: [Double]
    private var stamps: [Int]
    private var tick = 0

    init(from decoder: Decoder) throws {
        let data = try Payload(from: decoder)
        guard data.version == (data.follow == nil ? 1 : 2), data.inputs.count <= 256, data.inputs.allSatisfy(\.isFinite),
              data.layers.count <= 256, data.events.count <= 256, data.code.count <= 4096,
              !data.layers.isEmpty || !data.events.isEmpty else { throw SceneError.invalidPlan }
        inputs = data.inputs
        follow = data.follow
        if let follow = data.follow {
            guard !follow.id.isEmpty, inputs.indices.contains(follow.index) else { throw SceneError.invalidPlan }
        }
        preferHighFrameRate = data.preferHighFrameRate
        measureFrameIntervals = data.measureFrameIntervals ?? false
        var nodes = [Node]()
        nodes.reserveCapacity(data.code.count)
        for raw in data.code {
            let node = try Node(raw, nodes, inputs.count)
            nodes.append(node)
        }
        code = nodes
        layers = data.layers
        conditions = data.events
        for id in conditions {
            guard code.indices.contains(id), code[id].op.isCondition || code[id].op == .step else { throw SceneError.invalidPlan }
        }
        for layer in layers {
            let base = layer.base
            guard base.count == 5, base.allSatisfy(\.isFinite), !layer.bindings.isEmpty else { throw SceneError.invalidPlan }
            var frame = Frame(x: base[0], y: base[1], rotate: base[2], scaleX: base[3], scaleY: base[4])
            var keys = Set<Property>()
            for binding in layer.bindings {
                let isColor = binding.key == .color || binding.key == .backgroundColor
                guard isColor ? binding.colors?.count == 2 : binding.colors == nil,
                      keys.insert(binding.key).inserted, code.indices.contains(binding.id),
                      !code[binding.id].op.isCondition else { throw SceneError.invalidPlan }
                switch binding.key {
                case .value, .blur:
                    guard let id = layer.morph, !id.isEmpty else { throw SceneError.invalidPlan }
                    frame.morph = id
                case .opacity, .scrollLeft, .scrollTop, .color, .backgroundColor: break
                default: frame.hasTransform = true
                }
            }
            guard frame.morph == layer.morph else { throw SceneError.invalidPlan }
            frames.append(frame)
        }
        events = Array(repeating: .condition(false), count: conditions.count)
        stamps = Array(repeating: 0, count: code.count)
        results = Array(repeating: 0, count: code.count)
    }

    func isCondition(_ id: Int) -> Bool {
        code.indices.contains(id) && code[id].op.isCondition
    }

    /// 松手时短路求值，复用本次触摸已经计算过的节点。
    func matches(_ id: Int, _ values: [Double]) throws -> Bool {
        guard isCondition(id), values.count == inputs.count else { throw SceneError.invalidInput }
        return try read(id, values) != 0
    }

    private func read(_ id: Int, _ values: [Double]) throws -> Double {
        if stamps[id] == tick { return results[id] }
        let node = code[id]
        let result: Double
        switch node.op {
        case .constant: result = node.literal
        case .input: result = values[node.a]
        case .abs: result = try abs(read(node.a, values))
        case .step:
            // 与 Math.round 一致，恰好半档时向正方向取整，包括负数。
            let value = try read(node.a, values)
            let lower = floor(value)
            result = value - lower < 0.5 ? lower : lower + 1
        case .map: result = try node.mapped(read(node.a, values))
        case .clamp: result = try max(code[node.b].literal, min(code[node.c].literal, read(node.a, values)))
        case .when: result = try read(read(node.a, values) != 0 ? node.b : node.c, values)
        case .and: result = try read(node.a, values) != 0 ? read(node.b, values) : 0
        case .or: result = try read(node.a, values) != 0 ? 1 : read(node.b, values)
        case .add: result = try read(node.a, values) + read(node.b, values)
        case .sub: result = try read(node.a, values) - read(node.b, values)
        case .mul: result = try read(node.a, values) * read(node.b, values)
        case .div: result = try read(node.a, values) / read(node.b, values)
        case .hypot: result = try hypot(read(node.a, values), read(node.b, values))
        case .lt: result = try read(node.a, values) < read(node.b, values) ? 1 : 0
        case .lte: result = try read(node.a, values) <= read(node.b, values) ? 1 : 0
        case .gt: result = try read(node.a, values) > read(node.b, values) ? 1 : 0
        case .gte: result = try read(node.a, values) >= read(node.b, values) ? 1 : 0
        case .eq: result = try read(node.a, values) == read(node.b, values) ? 1 : 0
        }
        guard result.isFinite else { throw SceneError.nonFinite }
        results[id] = result
        stamps[id] = tick
        return result
    }

    /// 全部求值成功再发布这一帧。失败时保持上一帧的输出及条件，下一次求值自动丢弃部分缓存。
    func evaluate(_ values: [Double]) throws {
        guard values.count == inputs.count, values.allSatisfy({ $0.isFinite }) else { throw SceneError.invalidInput }
        tick += 1
        for layer in layers {
            for binding in layer.bindings { _ = try read(binding.id, values) }
        }
        for id in conditions { _ = try read(id, values) }
        for i in layers.indices {
            var frame = frames[i]
            for binding in layers[i].bindings {
                let v = results[binding.id]
                switch binding.key {
                case .x: frame.x = v
                case .y: frame.y = v
                case .rotate: frame.rotate = v
                case .scaleX: frame.scaleX = v
                case .scaleY: frame.scaleY = v
                case .opacity: frame.opacity = max(0, min(1, v))
                case .scrollLeft: frame.scrollLeft = max(0, v)
                case .scrollTop: frame.scrollTop = max(0, v)
                case .color: frame.color = binding.mixColor(v)
                case .backgroundColor: frame.backgroundColor = binding.mixColor(v)
                case .value: frame.value = max(0, min(1, v))
                case .blur: frame.blur = max(0, min(32, v))
                }
            }
            frames[i] = frame
        }
        for i in conditions.indices {
            let id = conditions[i]
            events[i] = code[id].op == .step ? .step(results[id]) : .condition(results[id] != 0)
        }
    }
}

/// 轨道位置为毫秒，采样与正向速度遵循 timeline.ts。暂停时下发静止值，反播方向由时钟处理。
struct MotionSceneTrack: Decodable {
    enum Curve: Decodable {
        case linear, bezier(Double, Double, Double, Double)
        case spring(decay: Double, omega: Double, oscillating: Bool, velocity: Double)
        case rotate, mirror, move, brake, hermite(Double)

        init(from decoder: Decoder) throws {
            let p = try [Double](from: decoder)
            guard let kind = p.first, p.allSatisfy(\.isFinite) else { throw SceneError.invalidTrack }
            switch kind {
            case 0 where p.count == 1: self = .linear
            case 1 where p.count == 5 && (0...1).contains(p[1]) && (0...1).contains(p[3]):
                self = p[1] == p[2] && p[3] == p[4] ? .linear : .bezier(p[1], p[2], p[3], p[4])
            case 2 where p.count == 4 && p[1] > 0 && p[2] >= 0:
                let decay = p[2] / 2
                let delta = p[1] - decay * decay
                guard delta.isFinite, (p[3] - decay).isFinite else { throw SceneError.invalidTrack }
                self = .spring(decay: decay, omega: sqrt(abs(delta)), oscillating: delta > 0, velocity: p[3])
            case 3 where p.count == 1: self = .rotate
            case 4 where p.count == 1: self = .mirror
            case 5 where p.count == 1: self = .move
            case 6 where p.count == 1: self = .brake
            case 7 where p.count == 2: self = .hermite(p[1])
            default: throw SceneError.invalidTrack
            }
        }

        private static let moveEnd = 1 - 9 * exp(-8.0)

        private func cubic(_ t: Double, _ first: Double, _ second: Double) -> Double {
            let u = 1 - t
            return 3 * u * u * t * first + 3 * u * t * t * second + t * t * t
        }

        func at(_ t: Double, _ duration: Double) -> Double {
            switch self {
            case .linear: return t
            case let .bezier(x1, y1, x2, y2):
                // 与 easing.ts 使用相同的收敛阈值。牛顿迭代越界时二分，兼顾端点附近的零斜率。
                var lo = 0.0, hi = 1.0, x = t
                for _ in 0..<18 {
                    let delta = cubic(x, x1, x2) - t
                    if abs(delta) < 1e-7 { break }
                    if delta < 0 { lo = x } else { hi = x }
                    let u = 1 - x
                    let slope = 3 * (u * u * x1 + 2 * u * x * (x2 - x1) + x * x * (1 - x2))
                    let next = x - delta / slope
                    x = next > lo && next < hi ? next : (lo + hi) / 2
                }
                return cubic(x, y1, y2)
            case let .spring(decay, omega, oscillating, velocity):
                if t <= 0 || t >= 1 { return t }
                let seconds = t * duration / 1000
                let bias = velocity - decay
                let error: Double
                if omega < 1e-5 {
                    error = (bias * seconds - 1) * exp(-decay * seconds)
                } else if oscillating {
                    let angle = omega * seconds
                    error = (bias * sin(angle) / omega - cos(angle)) * exp(-decay * seconds)
                } else {
                    let slow = exp((-decay + omega) * seconds)
                    let fast = exp((-decay - omega) * seconds)
                    error = (bias / omega * (slow - fast) - slow - fast) / 2
                }
                if t <= 0.8 { return 1 + error }
                let u = (1 - t) * 5
                return 1 + error * u * u * (3 - 2 * u)
            case .rotate: return (1 - cos(t * .pi)) / 2
            case .mirror: return t * t * t * (10 + t * (-15 + 6 * t))
            case .move:
                let elapsed = 8 * t
                return (1 - (1 + elapsed) * exp(-elapsed)) / Self.moveEnd
            case .brake: return t * (2 - t)
            case let .hermite(tangent): return t * t * (3 - 2 * t) + tangent * t * (1 - t) * (1 - t)
            }
        }
    }

    private struct Span: Decodable {
        let start, end, from, to: Double
        let curve: Curve
    }

    private struct Payload: Decodable {
        let value, position, duration: Double
        let direction: Int
        let spans: [Span]
    }

    let value, position, duration: Double
    let direction: Int
    private let spans: [Span]
    private var changes = [Span]()
    var constant: Bool { changes.isEmpty }

    init(from decoder: Decoder) throws {
        let data = try Payload(from: decoder)
        value = data.value
        position = data.position
        duration = data.duration
        direction = data.direction
        spans = data.spans
        guard value.isFinite, duration.isFinite, position.isFinite, position >= 0, position <= duration,
              (-1...1).contains(direction), spans.count <= 4096 else { throw SceneError.invalidTrack }
        if direction == 0 {
            guard duration == 0, spans.isEmpty else { throw SceneError.invalidTrack }
            return
        }
        guard !spans.isEmpty else { throw SceneError.invalidTrack }
        var previous = 0.0
        var previousValue = spans[0].from
        for span in spans {
            guard span.start.isFinite, span.end.isFinite, span.start >= previous, span.end >= span.start,
                  span.end <= duration, span.from.isFinite, span.to.isFinite, (span.to - span.from).isFinite
            else { throw SceneError.invalidTrack }
            if span.from != span.to || previousValue != span.from { changes.append(span) }
            previousValue = span.to
            previous = span.end
        }
    }

    /// 返回距下一次变化的毫秒数。离散跳变也需要在边界唤醒。
    func delay(_ time: Double, reverse: Bool) -> Double {
        var lo = 0, hi = changes.count
        while lo < hi {
            let mid = (lo + hi) / 2
            let span = changes[mid]
            let edge = reverse || span.from == span.to ? span.start : span.end
            if edge <= time { lo = mid + 1 } else { hi = mid }
        }
        if !reverse { return lo == changes.count ? .infinity : changes[lo].start - time }
        guard lo > 0 else { return .infinity }
        let span = changes[lo - 1]
        return time - (span.from == span.to ? span.start : span.end)
    }

    private func spanAt(_ time: Double) -> Span {
        var lo = 0, hi = spans.count
        while lo + 1 < hi {
            let mid = (lo + hi) / 2
            if spans[mid].start <= time { lo = mid } else { hi = mid }
        }
        return spans[lo]
    }

    func sample(_ time: Double) -> Double {
        if spans.isEmpty { return value }
        let span = spanAt(time)
        if time < span.start { return span.from }
        if time >= span.end { return span.to }
        let length = span.end - span.start
        let progress = span.curve.at((time - span.start) / length, length)
        return span.from + (span.to - span.from) * progress
    }

    func velocity(_ time: Double) -> Double {
        if spans.isEmpty { return 0 }
        let span = spanAt(time)
        if time < span.start || time >= span.end || span.from == span.to { return 0 }
        let delta = span.to - span.from
        let length = span.end - span.start
        if case .linear = span.curve { return delta / length * 1000 }
        if time == span.start {
            switch span.curve {
            case let .spring(_, _, _, velocity): return delta * velocity
            case .rotate, .mirror, .move: return 0
            case .brake: return delta * (2000 / length)
            case let .hermite(tangent): return delta * (tangent * 1000 / length)
            default: break
            }
        }
        let h = min(0.1, length / 1000)
        let a = max(span.start, time - h), b = min(span.end, time + h)
        return (sample(b) - sample(a)) / (b - a) * 1000
    }
}
