import UIKit

// 蒙版属于可视窗口，玻璃高光、文字和自定义指示器共用同一条渐变。
private final class FadeMaskView: UIView {
    override class var layerClass: AnyClass { CAGradientLayer.self }

    func update(left: Double, right: Double) {
        guard let gradient = layer as? CAGradientLayer else { return }
        let opaque = UIColor.black.cgColor
        let clear = UIColor.clear.cgColor
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        gradient.startPoint = CGPoint(x: 0, y: 0.5)
        gradient.endPoint = CGPoint(x: 1, y: 0.5)
        gradient.colors = [left > 0 ? clear : opaque, opaque, opaque, right > 0 ? clear : opaque]
        gradient.locations = [0, NSNumber(value: left), NSNumber(value: 1 - right), 1]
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
