import UIKit
import Metal
import MetalPerformanceShaders

/// 宿主只负责排版。预处理、合成和换目标共用一个有序队列，不回读像素。
public final class MioMotionMorph: NSObject {
    private static var instances = [String: MioMotionMorph]()
    private weak var host: UIView?
    private let plan: MotionGlyphPlan
    private let gpu: MotionGlyphMetal
    private var fields: [MTLBuffer]
    private var ink: MotionGlyphInk
    private var observer: NSKeyValueObservation?
    private var surface: MTLTexture?
    private var filter: MPSImageGaussianBlur?
    private(set) var current: MTLBuffer
    private(set) var value = 0.0
    private(set) var blur = 0.0
    private var hasFrame = false
    let layer = CAMetalLayer()

    /// 挂载前先验证完整计划，在没有绘制能力的设备上由调用方显示目标文字。
    public static func attach(id: String, host: UIView, data: String) -> Bool {
        guard Thread.isMainThread, !id.isEmpty, instances[id] == nil, data.utf8.count <= 65536,
              !host.bounds.isEmpty, let plan = try? JSONDecoder().decode(MotionGlyphPlan.self, from: Data(data.utf8)),
              plan.valid, let gpu = MotionGlyphMetal.shared, MPSSupportsMTLDevice(gpu.device),
              let paint = MioMotionMorph(host, plan, gpu) else { return false }
        MioMotion.withoutActions { host.layer.addSublayer(paint.layer) }
        guard paint.draw(0, 0) else {
            paint.unmount()
            return false
        }
        instances[id] = paint
        return true
    }

    /// -1 表示本次写入不接管该通道。
    public static func set(id: String, value: NSNumber, blur: NSNumber) -> Bool {
        let p = value.doubleValue, radius = blur.doubleValue
        guard Thread.isMainThread, let paint = instances[id], p == -1 || (0...1).contains(p),
              radius == -1 || (0...32).contains(radius) else { return false }
        return paint.draw(p == -1 ? nil : p, radius == -1 ? nil : radius)
    }

    /// 交换当前场和起点，不改缓存中的字形。保持前景虚化与渐变的当前状态。
    public static func retarget(id: String, text: String) -> Bool {
        guard Thread.isMainThread, let paint = instances[id], paint.mounted, paint.plan.accepts(text),
              let target = paint.gpu.digits(text, paint.plan), let scratch = paint.gpu.field(paint.plan)
        else { return false }
        paint.fields[0] = paint.current
        paint.fields[paint.fields.count - 1] = target
        paint.current = scratch
        paint.ink.capture(paint.value)
        paint.value = 0
        // 同一帧可以多次改目标，第二次仍须捕获有效的起点。
        paint.hasFrame = false
        return paint.draw(0, nil)
    }

    public static func detach(id: String) {
        MioMotion.onMain { instances.removeValue(forKey: id)?.unmount() }
    }

    static func resolve(_ id: String, in host: UIView) -> MioMotionMorph? {
        guard let paint = instances[id], paint.host === host, paint.mounted else { return nil }
        return paint
    }

    private var mounted: Bool {
        guard let host = host else { return false }
        return layer.superlayer === host.layer
    }

    private init?(_ host: UIView, _ plan: MotionGlyphPlan, _ gpu: MotionGlyphMetal) {
        guard let start = gpu.digits(plan.from, plan), let end = gpu.digits(plan.to, plan),
              let current = gpu.field(plan) else { return nil }
        var fields = [start]
        for pose in plan.via {
            guard let shape = gpu.shape(pose, plan) else { return nil }
            fields.append(shape)
        }
        fields.append(end)
        self.host = host
        self.plan = plan
        self.gpu = gpu
        self.fields = fields
        self.current = current
        ink = MotionGlyphInk(plan)
        super.init()
        layer.device = gpu.device
        layer.isOpaque = false
        layer.framebufferOnly = false
        layer.pixelFormat = .bgra8Unorm
        layer.frame = host.bounds
        layer.drawableSize = CGSize(width: plan.width, height: plan.height)
        observer = host.layer.observe(\.bounds) { [weak self] base, _ in
            MioMotion.withoutActions { self?.layer.frame = base.bounds }
        }
    }

    private func unmount() {
        observer?.invalidate()
        observer = nil
        MioMotion.withoutActions { layer.removeFromSuperlayer() }
    }

    /// 虚化只需要一张可复用的临时纹理。半径为零时直接合成到显示纹理。
    private func intermediate() -> MTLTexture? {
        if surface == nil {
            let spec = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: layer.pixelFormat,
                width: plan.width, height: plan.height, mipmapped: false)
            spec.usage = [.shaderRead, .shaderWrite]
            spec.storageMode = .private
            surface = gpu.device.makeTexture(descriptor: spec)
        }
        return surface
    }

    /// 两条独立轨道共享同一次合成。提交后由 GPU 负责呈现，不阻塞主线程等待计算。
    func draw(_ progress: Double?, _ radius: Double?) -> Bool {
        guard mounted, progress?.isFinite != false, radius?.isFinite != false else { return false }
        let p = min(1, max(0, progress ?? value))
        let soft = min(32, max(0, radius ?? blur))
        if hasFrame && value == p && blur == soft { return true }
        return autoreleasepool {
            guard let command = gpu.queue.makeCommandBuffer(), let drawable = layer.nextDrawable(),
                  let target = soft > 0 ? intermediate() : drawable.texture,
                  gpu.draw(command, plan, fields, current, ink.encode(p), p, target) else { return false }
            if soft > 0 {
                let sigma = Float(max(0.01, soft * plan.scale))
                if filter?.sigma != sigma {
                    filter = MPSImageGaussianBlur(device: gpu.device, sigma: sigma)
                    filter?.edgeMode = .zero
                }
                filter?.encode(commandBuffer: command, sourceTexture: target, destinationTexture: drawable.texture)
            }
            command.present(drawable)
            command.commit()
            value = p
            blur = soft
            hasFrame = true
            return true
        }
    }
}
