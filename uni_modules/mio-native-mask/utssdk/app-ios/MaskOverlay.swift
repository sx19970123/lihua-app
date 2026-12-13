import UIKit
import DCloudUniappRuntime

/**
 * 原生遮罩条带：页顶条带挂在宿主页的页面根视图上，窗口条带挂在 key window 上
 */
public class MaskOverlay {
    // 当前挂着的条带
    private static var strips: [MaskStripView] = []

    /**
     * 挂条带（替换已有）：contentTop 为页面内容区顶边（pt，窗口坐标），取 0 不挂页顶条带；
     * rects 为窗口条带的 [top, bottom, top, bottom…]（pt，窗口坐标）。
     * 页顶条带挂 host（宿主页的页面根视图）；host 为空或不贴着窗口顶时不挂
     */
    public static func showSwift(host: UIView?, contentTop: NSNumber, rects: Array<NSNumber>, topAlpha: NSNumber, windowAlpha: NSNumber, onTopTap: @escaping () -> Void, onWindowTap: @escaping () -> Void, onReady: @escaping (Bool) -> Void) {
        onMain {
            MaskOverlay.removeAll()
            let window = UTSiOS.getKeyWindow()
            guard window.bounds.height > 0 else {
                onReady(false)
                return
            }
            let pageTop = CGFloat(contentTop.doubleValue)
            var ready = pageTop <= 0
            // 条带自窗口顶起算：挂在有纵向偏移的视图上会错位
            if pageTop > 0, let pageHost = host, pageHost.window === window, abs(pageHost.convert(CGPoint(x: 0, y: 0), to: window).y) < 0.5 {
                MaskOverlay.add(on: pageHost, top: 0, bottom: pageTop, alpha: CGFloat(topAlpha.doubleValue), onTap: onTopTap)
                ready = true
            }
            var i = 0
            while i + 1 < rects.count {
                let top = CGFloat(rects[i].doubleValue)
                // 台前调度和分屏下，屏幕底边可以超出当前窗口。
                let bottom = min(CGFloat(rects[i + 1].doubleValue), window.bounds.height)
                if top >= 0 && bottom > top {
                    MaskOverlay.add(on: window, top: top, bottom: bottom, alpha: CGFloat(windowAlpha.doubleValue), onTap: onWindowTap, pinsBottom: true)
                }
                i += 2
            }
            onReady(ready)
        }
    }

    // 页内遮罩与条带在同一次主线程提交中改变，避免导航栏滞后一帧。
    public static func setFrameSwift(content: UIView, opacity: NSNumber, topAlpha: NSNumber, windowAlpha: NSNumber) {
        onMain { [weak content] in
            UIView.performWithoutAnimation {
                content?.alpha = CGFloat(opacity.doubleValue)
                MaskOverlay.paintStrips(topAlpha, windowAlpha)
            }
        }
    }

    // 只更新共享条带，供挂摘、切页或取不到页面节点时调用。
    public static func setAlphaSwift(topAlpha: NSNumber, windowAlpha: NSNumber) {
        onMain {
            MaskOverlay.paintStrips(topAlpha, windowAlpha)
        }
    }

    // 透明条带仍需响应点击，故只改变背景色的透明度。
    private static func paintStrips(_ topAlpha: NSNumber, _ windowAlpha: NSNumber) {
        for view in strips {
            let alpha = view.isWindowStrip ? windowAlpha : topAlpha
            view.backgroundColor = UIColor.black.withAlphaComponent(CGFloat(alpha.doubleValue))
        }
    }

    /**
     * 移除全部条带
     */
    public static func hideSwift() {
        onMain {
            MaskOverlay.removeAll()
        }
    }

    // 挂一条：铺满宿主视图的宽，纵向取窗口坐标的 [top, bottom]；宽度随宿主视图变化，贴底的条带高度不变、跟着宿主视图的底边走
    private static func add(on owner: UIView, top: CGFloat, bottom: CGFloat, alpha: CGFloat, onTap: @escaping () -> Void, pinsBottom: Bool = false) {
        let view = MaskStripView(frame: CGRect(x: 0, y: top, width: owner.bounds.width, height: bottom - top))
        view.autoresizingMask = pinsBottom ? [.flexibleWidth, .flexibleTopMargin] : [.flexibleWidth]
        // 只改变背景色的透明度，整条视图持续响应点击。
        view.backgroundColor = UIColor.black.withAlphaComponent(alpha)
        view.isWindowStrip = pinsBottom
        view.onTap = onTap
        owner.addSubview(view)
        MaskOverlay.strips.append(view)
    }

    private static func removeAll() {
        for view in MaskOverlay.strips {
            view.removeFromSuperview()
        }
        MaskOverlay.strips.removeAll()
    }

    // 统一入队，避免主线程上的摘除操作越过已排队的挂载操作。
    private static func onMain(_ block: @escaping () -> Void) {
        DispatchQueue.main.async(execute: block)
    }
}

/**
 * 单条遮罩：整条响应触摸，点一下回调
 */
class MaskStripView: UIView, UIGestureRecognizerDelegate {
    var isWindowStrip = false
    var onTap: (() -> Void)? = nil

    override init(frame: CGRect) {
        super.init(frame: frame)
        let tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
        // 与所在视图树的其它手势同时识别：挂在页面根视图下时，点按不被根视图上的手势取消
        tap.delegate = self
        addGestureRecognizer(tap)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        return true
    }

    @objc private func handleTap(_ sender: UITapGestureRecognizer) {
        onTap?()
    }
}
