import Foundation
import CoreGraphics

/// 缓存 CGPath 和静态线型，定位只需在有序的时间行中二分。
private final class IllustrationShape: Decodable {
    enum Field: String, CodingKey { case path, frames, dash, gapCovers, cap, join, miter, evenOdd }
    enum Failure: Error { case malformed }
    let path: CGPath
    let frames: [[CGFloat]]
    let dash: [CGFloat]
    let gapCovers: Bool
    let cap: CGLineCap
    let join: CGLineJoin
    let miter: CGFloat
    let evenOdd: Bool
    private var row = Array(repeating: CGFloat.zero, count: 17)

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: Field.self)
        let points = try data.decode([CGFloat].self, forKey: .path)
        frames = try data.decode([[CGFloat]].self, forKey: .frames)
        dash = try data.decode([CGFloat].self, forKey: .dash)
        gapCovers = try data.decode(Bool.self, forKey: .gapCovers)
        guard !frames.isEmpty, frames.allSatisfy({ $0.count == 17 }), dash.count % 2 == 0,
              dash.allSatisfy({ $0 >= 0 }), dash.isEmpty || dash.contains(where: { $0 > 0 }) else { throw Failure.malformed }
        let lineCap = try data.decode(String.self, forKey: .cap)
        let lineJoin = try data.decode(String.self, forKey: .join)
        cap = lineCap == "round" ? .round : lineCap == "square" ? .square : .butt
        join = lineJoin == "round" ? .round : lineJoin == "bevel" ? .bevel : .miter
        miter = try data.decode(CGFloat.self, forKey: .miter)
        evenOdd = try data.decode(Bool.self, forKey: .evenOdd)

        let outline = CGMutablePath()
        var i = 0
        func point() throws -> CGPoint {
            guard i + 1 < points.count else { throw Failure.malformed }
            defer { i += 2 }
            return CGPoint(x: points[i], y: points[i + 1])
        }
        while i < points.count {
            let op = points[i]
            i += 1
            switch op {
            case 0: outline.move(to: try point())
            case 1: outline.addLine(to: try point())
            case 2:
                let c1 = try point(), c2 = try point()
                outline.addCurve(to: try point(), control1: c1, control2: c2)
            case 3: outline.closeSubpath()
            default: throw Failure.malformed
            }
        }
        path = outline
    }

    /// 同时刻的两帧取后者，允许重复起点、离散帧和移除动画立即切换。
    private func sample(_ time: CGFloat) {
        var lo = 0, hi = frames.count
        while hi - lo > 1 {
            let mid = (lo + hi) / 2
            if frames[mid][0] <= time { lo = mid } else { hi = mid }
        }
        let a = frames[lo]
        if hi == frames.count || time <= a[0] {
            for i in 1..<17 { row[i] = a[i] }
        } else {
            let b = frames[hi], progress = (time - a[0]) / (b[0] - a[0])
            for i in 1..<17 { row[i] = a[i] + (b[i] - a[i]) * progress }
        }
    }

    /// 每条路径独立保留画笔和坐标系，先填充再描边。
    func draw(_ ctx: CGContext, _ time: CGFloat) {
        sample(time)
        let stroke = row[14] > 0 && row[15] > 0 && !(gapCovers && row[16] == dash.first)
        guard (stroke || row[10] > 0), row[1] * row[4] != row[2] * row[3] else { return }
        ctx.saveGState()
        ctx.concatenate(CGAffineTransform(a: row[1], b: row[2], c: row[3], d: row[4], tx: row[5], ty: row[6]))
        if row[10] > 0 {
            ctx.setFillColor(red: row[7]/255, green: row[8]/255, blue: row[9]/255, alpha: row[10])
            ctx.addPath(path)
            ctx.fillPath(using: evenOdd ? .evenOdd : .winding)
        }
        if stroke {
            ctx.setStrokeColor(red: row[11]/255, green: row[12]/255, blue: row[13]/255, alpha: row[14])
            ctx.setLineWidth(row[15])
            ctx.setLineCap(cap)
            ctx.setLineJoin(join)
            ctx.setMiterLimit(miter)
            if !dash.isEmpty { ctx.setLineDash(phase: row[16], lengths: dash) }
            ctx.addPath(path)
            ctx.strokePath()
        }
        ctx.restoreGState()
    }
}

/// 由播放器传入目标秒数，绘制过程不保存时钟。
struct IllustrationDrawing: Decodable {
    let duration: Double
    private let box: [CGFloat]
    private let figures: [IllustrationShape]
    var valid: Bool { duration > 0 && box.count == 4 && box[2] > 0 && box[3] > 0 && !figures.isEmpty }

    /// viewBox 使用 xMidYMid meet，在任意尺寸下等比居中。
    func draw(_ ctx: CGContext, size: CGSize, seconds: Double) {
        let scale = min(size.width / box[2], size.height / box[3])
        guard scale > 0 else { return }
        ctx.saveGState()
        ctx.translateBy(x: (size.width - box[2]*scale)/2 - box[0]*scale,
                        y: (size.height - box[3]*scale)/2 - box[1]*scale)
        ctx.scaleBy(x: scale, y: scale)
        for shape in figures { shape.draw(ctx, CGFloat(seconds)) }
        ctx.restoreGState()
    }
}
