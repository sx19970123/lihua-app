import UIKit

/// 只占用自身的渐变层。文字沿用宿主已经排好的字形位图，无需再创建 UILabel 或猜测换行。
public final class MioMotionGradient: NSObject {
    struct Pose: Decodable {
        let colors: [UInt32]
        let stops: [Double]
        let angle, width, position: Double

        var valid: Bool {
            colors.count >= 2 && colors.count == stops.count && stops.allSatisfy { (0...1).contains($0) } &&
            zip(stops, stops.dropFirst()).allSatisfy { $0 <= $1 } && angle.isFinite &&
            width > 0 && width <= 1 && (-0.5...1.5).contains(position)
        }
    }

    struct Plan: Decodable {
        enum Clip: String, Decodable { case background, text, mask }
        let clip: Clip
        let from, to: Pose
        let slide: Bool

        var valid: Bool {
            from.valid && to.valid && from.colors.count == to.colors.count &&
            (!slide || (from.colors == to.colors && from.stops == to.stops &&
                        from.width == to.width && from.angle == to.angle))
        }
    }

    private static var instances: [String: MioMotionGradient] = [:]
    private let id: String
    private weak var host: UIView?
    private let plan: Plan
    let layer = CAGradientLayer()
    private var observers: [NSKeyValueObservation] = []
    private var progress = 0.0
    private var copying = false
    private var original: CGImage?

    private init(_ id: String, _ host: UIView, _ plan: Plan) {
        self.id = id
        self.host = host
        self.plan = plan
    }

    // 字形快照和遮罩使用物理像素。先检查再触发 UIKit 的同步显示和位图分配。
    private static func fitsLayer(_ base: CALayer) -> Bool {
        let w = ceil(base.bounds.width * base.contentsScale)
        let h = ceil(base.bounds.height * base.contentsScale)
        return w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 4096 * 4096
    }

    public static func attach(id: String, host: UIView, data: String) -> Bool {
        guard Thread.isMainThread, instances[id] == nil, !host.bounds.isEmpty,
              let plan = try? JSONDecoder().decode(Plan.self, from: Data(data.utf8)), plan.valid else { return false }
        let base = host.layer
        if plan.clip != .background && !fitsLayer(base) { return false }
        if plan.clip == .mask && base.mask != nil { return false }
        if plan.clip == .text {
            base.displayIfNeeded()
            guard host.subviews.isEmpty, base.sublayers?.isEmpty != false, !base.isOpaque,
                  (base.backgroundColor?.alpha ?? 0) == 0,
                  base.contents != nil else { return false }
        }
        let paint = MioMotionGradient(id, host, plan)
        MioMotion.withoutActions { paint.mount(base) }
        instances[id] = paint
        return true
    }

    public static func set(id: String, progress: NSNumber) -> Bool {
        let value = progress.doubleValue
        guard Thread.isMainThread, (0...1).contains(value), let paint = instances[id], paint.mounted else { return false }
        MioMotion.withoutActions { paint.draw(value) }
        return true
    }

    public static func detach(id: String) {
        MioMotion.onMain {
            guard let paint = instances.removeValue(forKey: id) else { return }
            MioMotion.withoutActions { paint.unmount() }
        }
    }

    static func resolve(_ id: String, in view: UIView) -> MioMotionGradient? {
        guard let paint = instances[id], paint.plan.slide, paint.host === view, paint.mounted else { return nil }
        return paint
    }

    private var mounted: Bool {
        guard let base = host?.layer else { return false }
        return plan.clip == .mask ? base.mask === layer : layer.superlayer === base
    }

    private func mount(_ base: CALayer) {
        switch plan.clip {
        case .background:
            base.insertSublayer(layer, at: 0)
            observers.append(base.observe(\.cornerRadius) { [weak self] _, _ in self?.layout() })
        case .mask:
            base.mask = layer
        case .text:
            layer.mask = CALayer()
            copyGlyphs(base)
            base.addSublayer(layer)
            observers.append(base.observe(\.contents) { [weak self] base, _ in
                MioMotion.withoutActions { self?.copyGlyphs(base) }
            })
        }
        draw(0)
        observers.append(base.observe(\.bounds) { [weak self] _, _ in self?.layout() })
        if plan.clip != .background {
            observers.append(base.observe(\.contentsScale) { [weak self] _, _ in self?.layout() })
        }
    }

    private func copyGlyphs(_ base: CALayer) {
        guard !copying, let glyphs = layer.mask else { return }
        copying = true
        defer { copying = false }
        guard let content = base.contents else {
            original = nil
            glyphs.contents = nil
            return
        }
        if CFGetTypeID(content as CFTypeRef) == CGImage.typeID {
            original = (content as! CGImage)
        } else {
            // UIKit 绘制缓存不能当成 CGImage 传给另一个图层。只在字形变化时读取一次。
            guard Self.fitsLayer(base) else { return }
            let format = UIGraphicsImageRendererFormat()
            format.scale = base.contentsScale
            // render(in:) 会同时合成节点的透明度和遮罩，取样期间在同一事务内排除它们。
            let hidden = layer.isHidden, alpha = base.opacity, mask = base.mask
            layer.isHidden = true
            base.opacity = 1
            base.mask = nil
            let image = UIGraphicsImageRenderer(bounds: base.bounds, format: format).image { context in
                base.render(in: context.cgContext)
            }
            base.mask = mask
            base.opacity = alpha
            layer.isHidden = hidden
            original = image.cgImage
        }
        glyphs.contentsScale = base.contentsScale
        glyphs.contentsGravity = base.contentsGravity
        glyphs.contentsRect = base.contentsRect
        glyphs.contents = original
        base.contents = nil
    }

    private func unmount() {
        observers.forEach { $0.invalidate() }
        observers.removeAll()
        guard let base = host?.layer else { return }
        if base.mask === layer { base.mask = nil }
        if plan.clip == .text, base.contents == nil { base.contents = original }
        layer.removeFromSuperlayer()
        layer.mask = nil
    }

    private func mix(_ a: Double, _ b: Double, _ t: Double) -> Double {
        a * (1 - t) + b * t
    }

    /// 与 CSS 的三倍渐变保持相同投影，靠近边缘的色标也不会被截在 0 或 1。
    func locations(_ t: Double) -> [NSNumber] {
        let a = plan.from, b = plan.to
        let center = mix(a.position, b.position, t)
        let width = mix(a.width, b.width, t)
        return zip(a.stops, b.stops).map { x, y in
            NSNumber(value: (1 + center + (mix(x, y, t) - 0.5) * width) / 3)
        }
    }

    private func layout() {
        guard let base = host?.layer, !base.bounds.isEmpty else { return }
        if plan.clip != .background && !Self.fitsLayer(base) {
            Self.detach(id: id)
            return
        }
        let w = base.bounds.width, h = base.bounds.height
        let angle = mix(plan.from.angle, plan.to.angle, progress).truncatingRemainder(dividingBy: 360) * .pi / 180
        // Core Animation 在单位正方形内投影，先把物理方向换算到该坐标系，再求三倍行程。
        let x = sin(angle) * w, y = -cos(angle) * h
        let half = 1.5 * (abs(x) + abs(y)) / (x * x + y * y)
        MioMotion.withoutActions {
            layer.frame = base.bounds
            if plan.clip == .background {
                layer.cornerRadius = base.cornerRadius
                layer.maskedCorners = base.maskedCorners
            }
            layer.mask?.frame = layer.bounds
            layer.startPoint = CGPoint(x: 0.5 - half * x, y: 0.5 - half * y)
            layer.endPoint = CGPoint(x: 0.5 + half * x, y: 0.5 + half * y)
        }
    }

    private func draw(_ t: Double) {
        progress = t
        layer.locations = locations(t)
        if plan.slide && layer.colors != nil { return }
        layer.colors = zip(plan.from.colors, plan.to.colors).map { a, b in
            func channel(_ shift: Int) -> CGFloat {
                mix(Double((a >> shift) & 255), Double((b >> shift) & 255), t).rounded() / 255
            }
            return UIColor(red: channel(24), green: channel(16), blue: channel(8), alpha: channel(0)).cgColor
        }
        layout()
    }
}
