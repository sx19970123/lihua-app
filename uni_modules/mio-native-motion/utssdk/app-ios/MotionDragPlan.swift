import UIKit

/// 输入/输出均为逻辑 px。与通用触摸实现保持相同的取整、阻尼、目标与结束条件。
struct MotionDragPlan: Decodable {
    let preferHighFrameRate: Bool?
    let axis: String
    let min, max, step, initial, overshoot: Double
    let inertia, changes: Bool
    let layers: [Layer]

    enum Property: String, Decodable {
        case x, y, rotate, scaleX, scaleY, opacity
    }

    struct Mapping: Decodable {
        let key: Property
        let from, to: Double
    }

    struct Layer: Decodable {
        let base: [Double]
        let mappings: [Mapping]

        func apply(_ layer: CALayer, _ ratio: Double) {
            var pose = MotionPose(base)
            var transform = false
            for mapping in mappings {
                let value = mapping.from + ratio * (mapping.to - mapping.from)
                switch mapping.key {
                case .opacity:
                    layer.opacity = Float(Swift.max(0, Swift.min(1, value)))
                    continue
                case .x: pose.x = value
                case .y: pose.y = value
                case .rotate: pose.degrees = value
                case .scaleX: pose.scaleX = value
                case .scaleY: pose.scaleY = value
                }
                transform = true
            }
            if transform { layer.transform = pose.transform }
        }
    }

    func valid(for count: Int) -> Bool {
        (axis == "x" || axis == "y") && min < max && step >= 0 && overshoot >= 0 &&
            initial >= min && initial <= max && count > 0 && layers.count == count &&
            layers.allSatisfy { $0.base.count == 5 && !$0.mappings.isEmpty }
    }

    func bounded(_ x: Double) -> Double {
        Swift.max(min, Swift.min(max, x))
    }

    func snapped(_ x: Double) -> Double {
        let value = bounded(x)
        guard step > 0 else { return value }
        let nearest = min + ((value - min) / step).rounded() * step
        return max - value < abs(nearest - value) ? max : Swift.min(max, nearest)
    }

    func stretch(_ raw: Double) -> Double {
        let edge = bounded(raw)
        let over = (raw - edge) * 0.4
        return overshoot > 0 ? edge + overshoot * over / (overshoot + abs(over)) : edge
    }

    func grabbed(_ position: Double) -> Double {
        let edge = bounded(position)
        let extra = position - edge
        guard extra != 0 && overshoot > abs(extra) else { return position }
        return edge + extra * overshoot / (0.4 * (overshoot - abs(extra)))
    }

    struct Release {
        let start, from, to, duration: Double
        let spring: Bool

        func sample(_ now: Double) -> Double {
            let t = Swift.max(0, (now - start) / duration)
            if t >= 1 { return to }
            let progress = spring
                ? 1 - exp(-7 * t) * (cos(10 * t) + 0.7 * sin(10 * t))
                : 1 - (1 - t) * (1 - t)
            return from + (to - from) * progress
        }
    }

    func release(_ position: Double, velocity: Double, at now: Double) -> Release {
        let spring = bounded(position) != position
        let coast = inertia && abs(velocity) >= 120 && !spring
        let to = snapped(position + (coast ? velocity * abs(velocity) / 12000 : 0))
        let duration = spring ? 0.38 : coast ? Swift.max(0.08, Swift.min(0.32, abs(velocity) / 6000)) : 0.16
        return Release(start: now, from: position, to: to, duration: duration, spring: spring)
    }
}
