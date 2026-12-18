import Metal
import MetalPerformanceShaders

/// 全部文字层共用编译产物和有序队列，只有生成新字形时才上传一次灰阶位图。
final class MotionGlyphMetal {
    static let shared = MotionGlyphMetal()
    let device: MTLDevice
    let queue: MTLCommandQueue
    private let rows, glyph, contour, paint: MTLComputePipelineState
    private let cache = NSCache<NSString, AnyObject>()

    private init?() {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let lib = try? device.makeLibrary(source: Self.source, options: nil) else { return nil }
        self.device = device
        self.queue = queue
        func pipeline(_ name: String) -> MTLComputePipelineState? {
            guard let function = lib.makeFunction(name: name) else { return nil }
            return try? device.makeComputePipelineState(function: function)
        }
        guard let rows = pipeline("rows"), let glyph = pipeline("glyph"),
              let contour = pipeline("contour"), let paint = pipeline("paint") else { return nil }
        self.rows = rows
        self.glyph = glyph
        self.contour = contour
        self.paint = paint
        cache.totalCostLimit = 4 * 1024 * 1024
        cache.countLimit = 32
    }

    /// 每个像素同时保存有符号距离和原始覆盖率，端点直接使用覆盖率。
    func field(_ plan: MotionGlyphPlan) -> MTLBuffer? {
        device.makeBuffer(length: plan.width * plan.height * MemoryLayout<SIMD2<Float>>.stride,
                          options: .storageModeShared)
    }

    /// 所有核都用同一幅面的像素坐标，尺寸无需凑整为线程组的倍数。
    private func encode(_ command: MTLCommandBuffer, _ program: MTLComputePipelineState,
                        _ plan: MotionGlyphPlan, _ bind: (MTLComputeCommandEncoder) -> Void) -> Bool {
        guard let encoder = command.makeComputeCommandEncoder() else { return false }
        encoder.setComputePipelineState(program)
        var size = SIMD2<UInt32>(UInt32(plan.width), UInt32(plan.height))
        encoder.setBytes(&size, length: MemoryLayout.size(ofValue: size), index: 0)
        bind(encoder)
        let grid = MTLSize(width: (plan.width + 15) / 16, height: (plan.height + 7) / 8, depth: 1)
        encoder.dispatchThreadgroups(grid, threadsPerThreadgroup: MTLSize(width: 16, height: 8, depth: 1))
        encoder.endEncoding()
        return true
    }

    /// 缓存命中时不再排版，也不重新生成两次距离变换。
    func digits(_ text: String, _ plan: MotionGlyphPlan) -> MTLBuffer? {
        let key = "\(text)/\(plan.width)/\(plan.height)/\(plan.font)/\(plan.weight)/\(plan.pitch)/\(plan.fade)" as NSString
        if let buffer = cache.object(forKey: key) as? MTLBuffer { return buffer }
        let count = plan.width * plan.height
        guard let mask = device.makeBuffer(length: count, options: .storageModeShared),
              plan.rasterize(text, into: mask.contents()),
              let command = queue.makeCommandBuffer(), let result = field(plan),
              let tmp = device.makeBuffer(length: plan.fade ? 8 : count * 8, options: .storageModePrivate) else { return nil }
        if !plan.fade && !encode(command, rows, plan, { encoder in
            encoder.setBuffer(mask, offset: 0, index: 1)
            encoder.setBuffer(tmp, offset: 0, index: 2)
        }) { return nil }
        guard encode(command, glyph, plan, { encoder in
            var fade: UInt32 = plan.fade ? 1 : 0
            encoder.setBuffer(mask, offset: 0, index: 1)
            encoder.setBuffer(tmp, offset: 0, index: 2)
            encoder.setBuffer(result, offset: 0, index: 3)
            encoder.setBytes(&fade, length: 4, index: 4)
        }) else { return nil }
        command.commit()
        cache.setObject(result, forKey: key, cost: result.length)
        return result
    }

    /// 中间形态在挂载时各算一次，关键帧只选相邻的两个场。
    func shape(_ pose: MotionGlyphPlan.Contour, _ plan: MotionGlyphPlan) -> MTLBuffer? {
        guard let command = queue.makeCommandBuffer(), let result = field(plan) else { return nil }
        let ellipses = pose.blobs.map { SIMD4<Float>(Float($0.x), Float($0.y), Float($0.rx), Float($0.ry)) }
        var info = SIMD4<Float>(Float(ellipses.count), Float(pose.smooth), Float(pose.blobs[0].reach), 0)
        guard encode(command, contour, plan, { encoder in
            encoder.setBuffer(result, offset: 0, index: 1)
            encoder.setBytes(&info, length: 16, index: 2)
            ellipses.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 3) }
        }) else { return nil }
        command.commit()
        return result
    }

    /// 在写回当前轮廓的同时合成预乘颜色。虚化只读取字形纹理，不取样宿主背景。
    func draw(_ command: MTLCommandBuffer, _ plan: MotionGlyphPlan, _ fields: [MTLBuffer],
              _ current: MTLBuffer, _ color: [SIMD4<Float>], _ value: Double, _ output: MTLTexture) -> Bool {
        var index = 0
        while index < plan.via.count && plan.via[index].at < value { index += 1 }
        let left = index == 0 ? 0 : plan.via[index - 1].at
        let right = index == plan.via.count ? 1 : plan.via[index].at
        let u = (value - left) / (right - left)
        let t = plan.via.isEmpty ? u : u * u * (3 - 2 * u)
        var info = SIMD4<Float>(Float(t), Float(plan.font * 0.1 * t * (1 - t)),
                                Float((color.count - 1) / 2), plan.fade ? 1 : 0)
        return encode(command, paint, plan) { encoder in
            encoder.setBuffer(fields[index], offset: 0, index: 1)
            encoder.setBuffer(fields[index + 1], offset: 0, index: 2)
            encoder.setBuffer(current, offset: 0, index: 3)
            encoder.setBytes(&info, length: 16, index: 4)
            color.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 5) }
            encoder.setTexture(output, index: 0)
        }
    }

    /// 距离变换分行列两遍。沿每个方向找到当前距离以内的候选点后即可停止。
    private static let source = """
    #include <metal_stdlib>
    using namespace metal;

    float2 seed(uchar pixel) {
        float v = 0.5f - float(pixel) / 255.0f;
        return float2(pixel == 0 ? 1e7f : max(v,0.0f) * max(v,0.0f),
                      pixel == 255 ? 1e7f : min(v,0.0f) * min(v,0.0f));
    }

    kernel void rows(constant uint2 &size [[buffer(0)]], device const uchar *mask [[buffer(1)]],
                     device float2 *tmp [[buffer(2)]], uint2 p [[thread_position_in_grid]]) {
        if (any(p >= size)) return;
        uint i = p.y * size.x + p.x;
        float2 d = seed(mask[i]);
        for (uint k = 1; k < size.x; k++) {
            float r = float(k*k);
            if (r >= max(d.x,d.y)) break;
            if (p.x >= k) d = min(d, seed(mask[i-k]) + r);
            if (p.x+k < size.x) d = min(d, seed(mask[i+k]) + r);
        }
        tmp[i] = d;
    }

    kernel void glyph(constant uint2 &size [[buffer(0)]], device const uchar *mask [[buffer(1)]],
                      device const float2 *tmp [[buffer(2)]], device float2 *field [[buffer(3)]],
                      constant uint &fade [[buffer(4)]], uint2 p [[thread_position_in_grid]]) {
        if (any(p >= size)) return;
        uint i = p.y * size.x + p.x;
        float a = float(mask[i]) / 255.0f;
        if (fade) { field[i] = float2(0,a); return; }
        float2 d = tmp[i];
        for (uint k = 1; k < size.y; k++) {
            float r = float(k*k);
            if (r >= max(d.x,d.y)) break;
            if (p.y >= k) d = min(d, tmp[i-k*size.x] + r);
            if (p.y+k < size.y) d = min(d, tmp[i+k*size.x] + r);
        }
        field[i] = float2(sqrt(d.x) - sqrt(d.y), a);
    }

    kernel void contour(constant uint2 &size [[buffer(0)]], device float2 *field [[buffer(1)]],
                        constant float4 &info [[buffer(2)]], constant float4 *blobs [[buffer(3)]],
                        uint2 p [[thread_position_in_grid]]) {
        if (any(p >= size)) return;
        float d = 1e6f;
        for (int j = 0; j < int(info.x); j++) {
            float4 blob = blobs[j];
            float2 v = float2(p) + 0.5f - blob.xy;
            v.x = max(0.0f, abs(v.x)-info.z);
            float b = (length(v / blob.zw) - 1.0f) * min(blob.z,blob.w);
            float h = max(0.0f, info.y - abs(d-b));
            d = min(d,b) - (h > 0 ? h*h/(4.0f*info.y) : 0.0f);
        }
        field[p.y*size.x+p.x] = float2(d,saturate(0.5f-d));
    }

    kernel void paint(constant uint2 &size [[buffer(0)]], device const float2 *a [[buffer(1)]],
                      device const float2 *b [[buffer(2)]], device float2 *current [[buffer(3)]],
                      constant float4 &info [[buffer(4)]], constant float4 *ink [[buffer(5)]],
                      texture2d<float, access::write> image [[texture(0)]], uint2 p [[thread_position_in_grid]]) {
        if (any(p >= size)) return;
        uint i = p.y*size.x+p.x;
        float t = info.x;
        float2 v = t <= 0 ? a[i] : t >= 1 ? b[i] : mix(a[i],b[i],t);
        if (info.w == 0 && t > 0 && t < 1) {
            v.x -= info.y;
            v.y = saturate(0.5f-v.x);
        }
        current[i] = v;
        float4 color = ink[1];
        if (info.z > 1) {
            float4 axis = ink[0];
            float u = 0.5f + (dot(float2(p)+0.5f-float2(size)*0.5f,axis.xy)+0.5f-axis.z) / axis.w;
            for (int j=1; j<int(info.z); j++) {
                float lo=ink[2*j].x, hi=ink[2*j+2].x;
                float weight = hi>lo ? saturate((u-lo)/(hi-lo)) : float(u>=hi);
                color = mix(color,ink[2*j+1],weight);
            }
        }
        float alpha = color.w * v.y;
        image.write(float4(color.xyz*alpha,alpha),p);
    }
    """
}
