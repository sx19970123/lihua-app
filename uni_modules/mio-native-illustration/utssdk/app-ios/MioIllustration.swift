import UIKit

/// 绑定在 native-view 下的透明绘制层。仅可见播放期间持有显示刷新回调。
public final class MioIllustration: UIView {
    private static var instances: [String: MioIllustration] = [:]
    private var drawing: IllustrationDrawing?
    private var link: CADisplayLink?
    private var start = 0.0, origin = 0.0, rate = 0.0, position = 0.0
    private var loop = false

    /// 在主线程一次性装载坐标与关键帧，失败时让组件走 Canvas。
    public static func make(id: String, data: String) -> UIView? {
        guard Thread.isMainThread, instances[id] == nil,
              let movie = try? JSONDecoder().decode(IllustrationDrawing.self, from: Data(data.utf8)), movie.valid else { return nil }
        let view = MioIllustration(frame: .zero)
        view.drawing = movie
        view.isOpaque = false
        view.backgroundColor = .clear
        view.contentMode = .redraw
        view.isUserInteractionEnabled = false
        instances[id] = view
        return view
    }

    /// 一条指令同时定义起点、倍速与循环，拖动进度时可直接定位。
    public static func update(id: String, seconds: NSNumber, rate: NSNumber, loop: Bool) -> Bool {
        guard Thread.isMainThread, let view = instances[id], let movie = view.drawing else { return false }
        view.origin = min(movie.duration, max(0, seconds.doubleValue))
        view.position = view.origin
        view.start = CACurrentMediaTime()
        view.rate = max(0, rate.doubleValue)
        view.loop = loop
        view.setNeedsDisplay()
        view.refresh()
        return true
    }

    /// 解绑时同步打断 CADisplayLink 对目标视图的持有。
    public static func detach(id: String) {
        guard let view = instances.removeValue(forKey: id) else { return }
        view.rate = 0
        view.refresh()
        view.drawing = nil
    }

    public override func didMoveToWindow() {
        super.didMoveToWindow()
        refresh()
    }

    /// UIKit 在进入 draw 前已分配位图。只限制绘制倍率，保留画框和矢量坐标。
    public override func layoutSubviews() {
        super.layoutSubviews()
        let extent = max(bounds.width, bounds.height)
        let display = traitCollection.displayScale
        guard extent > 0, display > 0 else { return }
        let scale = min(display, 4096 / extent)
        if contentScaleFactor != scale { contentScaleFactor = scale }
    }

    /// 离开窗口、暂停、播完时均停止刷新。
    private func refresh() {
        guard window != nil && rate > 0 else {
            link?.invalidate()
            link = nil
            return
        }
        if link != nil { return }
        let display = CADisplayLink(target: self, selector: #selector(tick))
        display.preferredFramesPerSecond = 60
        display.add(to: .main, forMode: .common)
        link = display
    }

    /// 使用绝对时间，跳帧不会推迟动画终点。
    @objc private func tick() {
        guard let movie = drawing, rate > 0 else { return }
        let next = origin + (CACurrentMediaTime() - start) * rate
        position = loop ? next.truncatingRemainder(dividingBy: movie.duration) : min(next, movie.duration)
        if !loop && next >= movie.duration {
            rate = 0
            refresh()
        }
        setNeedsDisplay()
    }

    public override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext() else { return }
        drawing?.draw(ctx, size: bounds.size, seconds: position)
    }
}
