import UIKit
import CoreText

/// 与 morph-plan.ts 共用字框和实际像素坐标，所有分配尺寸在进入 Metal 前验证。
struct MotionGlyphPlan: Decodable {
    struct Blob: Decodable {
        let x, y, rx, ry, reach: Double

        /// 参数限制在画布量级，避免除零和超大浮点数。
        func valid(_ width: Int, _ height: Int) -> Bool {
            x >= 0 && x <= Double(width) + 1 && y >= 0 && y <= Double(height) + 1 &&
            rx >= 0.5 && rx <= Double(width) + 1 && ry >= 0.5 && ry <= Double(height) + 1 &&
            reach >= 0 && reach <= Double(width)
        }
    }

    struct Contour: Decodable {
        let at, smooth: Double
        let blobs: [Blob]
    }

    let from, to: String
    let width, height, weight: Int
    let scale, font, pitch: Double
    let fade: Bool
    let via: [Contour]
    let color: UInt32
    let fill: MioMotionGradient.Plan?

    var valid: Bool {
        guard (1...1024).contains(width), (1...512).contains(height), width * height <= 160000,
              (1...12).contains(from.utf8.count), accepts(from), accepts(to),
              [400, 500, 600, 700].contains(weight), scale > 0, scale <= 4,
              font >= 6, font <= Double(height) + 1, pitch > 0, pitch * Double(from.utf8.count) <= Double(width) + 1,
              via.count <= 6, !fade || via.isEmpty else { return false }
        if let fill = fill, !fill.valid || fill.clip != .text || fill.from.colors.count > 16 { return false }
        var last = 0.0
        for contour in via {
            guard contour.at > last, contour.at < 1, (0...font).contains(contour.smooth),
                  (1...16).contains(contour.blobs.count), contour.blobs.allSatisfy({ $0.valid(width, height) })
            else { return false }
            last = contour.at
        }
        return true
    }

    /// 换目标只接受能复用原排版和纹理的同位数数字。
    func accepts(_ digits: String) -> Bool {
        digits.utf8.count == from.utf8.count && digits.utf8.allSatisfy { (48...57).contains($0) }
    }

    /// 固定字位，全部数字使用同一条基线。只在缓存未命中时调用 Core Text。
    func rasterize(_ text: String, into bytes: UnsafeMutableRawPointer) -> Bool {
        guard let context = CGContext(data: bytes, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                                      bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
        let face = UIFont.monospacedDigitSystemFont(ofSize: font,
                    weight: weight == 700 ? .bold : weight == 600 ? .semibold : weight == 500 ? .medium : .regular)
        let attributes: [NSAttributedString.Key: Any] = [.font: face, .foregroundColor: UIColor.white]
        let baseline = (Double(height) - face.capHeight) / 2
        let center = Double(width) / 2
        context.setFillColor(gray: 0, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        for (index, digit) in text.enumerated() {
            let line = CTLineCreateWithAttributedString(NSAttributedString(string: String(digit), attributes: attributes))
            let advance = CTLineGetTypographicBounds(line, nil, nil, nil)
            let x = center + (Double(index) - Double(text.utf8.count - 1) / 2) * pitch - advance / 2
            context.textPosition = CGPoint(x: x, y: baseline)
            CTLineDraw(line, context)
        }
        return true
    }
}

/// 颜色与位置在提交帧时插值，中断时保留当前的渐变作为新起点。
struct MotionGlyphInk {
    private var from: MioMotionGradient.Pose
    private let to: MioMotionGradient.Pose
    private let width, height: Double

    init(_ plan: MotionGlyphPlan) {
        let solid = MioMotionGradient.Pose(colors: [plan.color], stops: [0], angle: 90, width: 1, position: 0.5)
        from = plan.fill?.from ?? solid
        to = plan.fill?.to ?? solid
        width = Double(plan.width)
        height = Double(plan.height)
    }

    /// 与前端按 RGBA 分量取整的规则一致。
    private func pose(_ value: Double) -> MioMotionGradient.Pose {
        if value <= 0 || from.colors.count == 1 { return from }
        if value >= 1 { return to }
        func mix(_ a: Double, _ b: Double) -> Double { a * (1 - value) + b * value }
        let colors = zip(from.colors, to.colors).map { a, b in
            var color: UInt32 = 0
            for shift in [24, 16, 8, 0] {
                color |= UInt32(mix(Double((a >> shift) & 255), Double((b >> shift) & 255)).rounded()) << shift
            }
            return color
        }
        return .init(colors: colors, stops: zip(from.stops, to.stops).map(mix), angle: mix(from.angle, to.angle),
                     width: mix(from.width, to.width), position: mix(from.position, to.position))
    }

    /// 保留当前颜色，使重定向时的第一帧与旧画面相同。
    mutating func capture(_ value: Double) { from = pose(value) }

    /// 首项给出投影向量与中心。随后每个色标由颜色和位置两个向量表示。
    func encode(_ value: Double) -> [SIMD4<Float>] {
        let frame = pose(value)
        let radians = frame.angle.truncatingRemainder(dividingBy: 360) * .pi / 180
        let x = sin(radians), y = -cos(radians)
        let span = abs(x) * width + abs(y) * height
        var result: [SIMD4<Float>] = [.init(Float(x / span), Float(y / span), Float(frame.position),
                                            Float(max(1e-7, frame.width)))]
        for (color, stop) in zip(frame.colors, frame.stops) {
            result.append(SIMD4<Float>(Float(color >> 24), Float((color >> 16) & 255),
                                       Float((color >> 8) & 255), Float(color & 255)) / 255)
            result.append(.init(Float(stop), 0, 0, 0))
        }
        return result
    }
}
