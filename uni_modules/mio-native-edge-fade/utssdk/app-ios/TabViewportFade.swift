import UIKit

// 蒙版属于可视窗口，玻璃高光、文字和自定义指示器共用同一条渐变。
private final class FadeMaskView: UIView {
    override class var layerClass: AnyClass { CAGradientLayer.self }

    // 每侧最外一段完全透明，后四段平滑渐显。
    private static let ramp = [0.0, 0, 0.15625, 0.5, 0.84375, 1].map {
        UIColor(white: 0, alpha: CGFloat($0)).cgColor
    }
    private static let reverseRamp = Array(ramp.reversed())
    private static let solid = [UIColor.black.cgColor]
    private var fadesLeft = false
    private var fadesRight = false

    // 已经滚到头的一侧只保留不透明端点，防止同位置的透明色标影响首尾。
    func update(left: Double, right: Double) {
        guard let gradient = layer as? CAGradientLayer else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if fadesLeft != (left > 0) || fadesRight != (right > 0) {
            fadesLeft = left > 0
            fadesRight = right > 0
            gradient.startPoint = CGPoint(x: 0, y: 0.5)
            gradient.endPoint = CGPoint(x: 1, y: 0.5)
            gradient.colors = (fadesLeft ? Self.ramp : Self.solid) + (fadesRight ? Self.reverseRamp : Self.solid)
        }
        let l = left / 5, r = right / 5
        let start: [Double] = fadesLeft ? [0, l, 2*l, 3*l, 4*l, left] : [0]
        let end: [Double] = fadesRight ? [1-right, 1-4*r, 1-3*r, 1-2*r, 1-r, 1] : [1]
        gradient.locations = (start + end).map { NSNumber(value: $0) }
        CATransaction.commit()
    }
}

public final class TabViewportFade {
    public static func applySwift(view: UIView?, left: NSNumber, right: NSNumber) {
        let update = { [weak view] in
            guard let view = view else { return }
            if left.doubleValue <= 0 && right.doubleValue <= 0 {
                if view.mask is FadeMaskView { view.mask = nil }
                return
            }
            let mask = view.mask as? FadeMaskView ?? FadeMaskView(frame: view.bounds)
            mask.frame = view.bounds
            mask.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            mask.update(left: left.doubleValue, right: right.doubleValue)
            if view.mask !== mask { view.mask = mask }
        }
        if Thread.isMainThread { update() } else { DispatchQueue.main.async(execute: update) }
    }
}
