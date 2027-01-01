import UIKit
import Metal

/// 与 motion-ios.mjs 配套，在显示中的 UIKit 图层上验证脚本测试无法观测的行为。
@main
final class MotionTests: UIResponder, UIApplicationDelegate {}

/// 玻璃子视图依赖宿主的 alpha 更新，单独检查模型层的 opacity 无法发现遗漏。
private final class PanelView: UIView {
    var alphaWrites = [CGFloat]()
    override var alpha: CGFloat {
        didSet { alphaWrites.append(alpha) }
    }
}

/// UIKit 自绘文字使用系统绘制缓存。用固定的笔画与空白，独立验证透明度和遮罩不会被烘入字形。
private final class InkView: UIView {
    override func draw(_ rect: CGRect) {
        UIColor.white.setFill()
        UIRectFill(bounds.insetBy(dx: 20, dy: 0))
    }
}

@objc(MotionScene)
final class MotionScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let a = PanelView(frame: CGRect(x: 100, y: 160, width: 60, height: 60))
    private let b = UIView(frame: CGRect(x: 100, y: 260, width: 60, height: 60))
    private let host = UIView(frame: CGRect(x: 30, y: 380, width: 300, height: 60))
    private var errors = 0
    private var notifications = [String]()
    private var completions = 0
    private var samples: [(CGFloat, Float)] = []

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let screen = scene as? UIWindowScene else { return }
        let root = UIViewController()
        window = UIWindow(windowScene: screen)
        window?.rootViewController = root
        root.view.backgroundColor = .white
        for v in [a, b, host] {
            root.view.addSubview(v)
            v.backgroundColor = .systemBlue
        }
        window?.makeKeyAndVisible()
        after(0.4) { self.frameRate(screen) }
        after(15) { print("MIO_MOTION_TIMEOUT"); exit(2) }
    }

    private func after(_ delay: Double, _ run: @escaping () -> Void) {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: run)
    }

    private func data(_ name: String) -> String {
        try! String(contentsOf: Bundle.main.url(forResource: name, withExtension: "json")!, encoding: .utf8)
    }

    private func check(_ pass: Bool, _ text: String) {
        if !pass { errors += 1 }
        print((pass ? "ok  " : "FAIL  ") + text)
    }

    private func scrolling() {
        let id = "scroll"
        let row = UIScrollView(frame: CGRect(x: 0, y: 0, width: 120, height: 120))
        let column = UIScrollView(frame: row.frame)
        let marker = UIView()
        row.contentSize = CGSize(width: 800, height: 120)
        column.contentSize = CGSize(width: 120, height: 800)
        let plan = data(id)
        check(!MioMotionScene.attach(id: id, targets: MioMotionTargets([row, column, marker]), data: plan)
              && marker.transform.isIdentity, "缺少滚动写入能力时整组拒绝")
        let targets = MioMotionTargets()
        var writes = 0
        targets.append(view: row, scroll: { horizontal, value in
            if horizontal { row.contentOffset.x = CGFloat(value.doubleValue) }
            writes += 1
        })
        targets.append(view: column, scroll: { horizontal, value in
            if !horizontal { column.contentOffset.y = CGFloat(value.doubleValue) }
            writes += 1
        })
        targets.append(view: marker)
        check(MioMotionScene.attach(id: id, targets: targets, data: plan) &&
              row.contentOffset.x == 12 && column.contentOffset.y == 36 && marker.transform.tx == -12,
              "滚动偏移与指示条同时生效")
        row.contentOffset.x = 60
        column.contentOffset.y = 90
        check(MioMotionScene.update(id: id, data: data("scroll0")) && row.alpha == 0.5 &&
              row.contentOffset.x == 60 && column.contentOffset.y == 90 && writes == 2, "透明度更新保留手动滚动")
        check(MioMotionScene.update(id: id, data: data("scroll1")) && row.contentOffset.x == 80 &&
              marker.transform.tx == -80 && column.contentOffset.y == 90, "水平接管不影响垂直偏移")
        check(MioMotionScene.update(id: id, data: data("scroll2")) && column.contentOffset.y == 0 &&
              writes == 4, "只提交发生变化的轴，负值回到起点")
        row.contentOffset.x = 101
        MioMotionScene.detach(id: id)
        check(row.contentOffset.x == 101 && writes == 4, "卸载后保留实际滚动位置")
    }

    private func frameRate(_ screen: UIWindowScene) {
        scrolling()
        let rate = MotionGestureRate()
        check(!MioMotionDisplay.highRate && MioMotionDisplay.range(120) == .default,
              "冷启动跟随系统，不锁定最低或最高帧率")
        if #available(iOS 18.0, *) {
            rate.moved(in: host, at: 0, measure: true)
            check(rate.active && !rate.continuous && MotionWindowRate.shared.links.isEmpty,
                  "默认手势只被动观测系统更新，不申请连续帧")
            rate.stop()
        }
        rate.moved(in: host, at: 0, preferHigh: true)
        check(rate.continuous && !MioMotionDisplay.highRate &&
              MioMotionDisplay.range(120, preferHigh: true).preferred == 120, "只有本次调用优先高刷")
        rate.stop()
        MioMotionDisplay.setHighRate(enabled: true)
        let high = MioMotionDisplay.range(120)
        check(high.maximum == 120 && high.preferred == 120 && high.minimum == 80, "高刷屏优先请求上限")
        check(MioMotionDisplay.range(60) == .default && MioMotionDisplay.range(90).preferred == 90,
              "普通屏沿用系统，其他高刷屏按实际能力取值")
        if #available(iOS 18.0, *) {
            let app = MotionWindowRate.shared
            let link = app.links[ObjectIdentifier(screen)]
            link?.preferredFrameRateRange = high
            MioMotionDisplay.setHighRate(enabled: true)
            check(link != nil && link === app.links[ObjectIdentifier(screen)] && link?.isEnabled == true &&
                  link?.requiresContinuousUpdates == false, "前台窗口只登记一次，不常驻请求刷新")
            MioMotionDisplay.setHighRate(enabled: false)
            check(app.links.isEmpty && link?.isEnabled == false, "系统策略解除窗口联动")
        }
        MioMotionDisplay.setHighRate(enabled: false)
        rate.moved(in: host, at: 0)
        check(!rate.active && MioMotionDisplay.range(120) == .default, "系统策略不注册额外手势时钟")
        MioMotionDisplay.setHighRate(enabled: true)
        rate.moved(in: host, at: 1, preferHigh: false)
        check(!rate.active && MioMotionDisplay.range(120, preferHigh: false) == .default &&
              MioMotionDisplay.highRate, "手势场景可显式取消本次申请，保留全局偏好")
        rate.moved(in: host, at: 1)
        check(rate.active && rate.sample == nil, "正在移动才请求连续更新，短拖没有虚假的帧率")
        for i in 1...6 {
            self.after(0.05 * Double(i)) { rate.moved(in: self.host, at: 1 + Double(i) * 0.05) }
        }
        self.after(0.65) {
            let sample = rate.sample
            self.check(!rate.active && sample?.maximum == screen.screen.maximumFramesPerSecond &&
                       sample?.touches == 20 && (sample?.updates ?? 0) > 0, "停手释放更新请求，区分触摸和显示回调")
            rate.moved(in: self.host, at: 2)
            self.check(rate.active && rate.sample == nil, "再次移动重新采样")
            rate.stop()
            self.check(!rate.active, "结束跟手立即停止请求")
            self.play()
        }
    }

    private func play() {
        checkIdleAndSpin()
        let other = CABasicAnimation(keyPath: "cornerRadius")
        other.fromValue = 0
        other.toValue = 20
        other.duration = 6
        a.layer.add(other, forKey: "other")
        MioMotion.play(id: "invalid", views: [a], data: data("group")) { error in
            self.check(!error.isEmpty && self.a.layer.animation(forKey: "mio.motion.invalid") == nil, "整组拒绝")
        }
        MioMotion.play(id: "group", views: [a, b], data: data("group")) { error in
            self.completions += 1
            self.check(error.isEmpty, "整组结束")
        }
        after(0.24) {
            let x = self.a.layer.presentation()?.transform.m41 ?? -1
            let opacity = Double(self.b.layer.presentation()?.opacity ?? -1)
            self.check(x > 1 && x < 99 && abs(x - 100 * opacity) < 3, "呈现层同步 x=\(x), opacity=\(opacity)")
        }
        after(0.72) {
            self.check(self.completions == 1 && self.a.layer.transform.m41 == 100 && self.b.layer.opacity == 1,
                       "结束只通知一次，模型层保留终点")
            self.repeatAndCancel()
        }
    }

    private func checkIdleAndSpin() {
        let spinner = UIView(frame: CGRect(x: 12, y: 12, width: 24, height: 24))
        let badge = UIView(frame: spinner.frame)
        host.addSubview(spinner)
        host.addSubview(badge)
        MioMotion.play(id: "spin", views: [spinner], data: data("spin")) { _ in }
        let group = spinner.layer.animation(forKey: "mio.motion.spin") as? CAAnimationGroup
        let rotation = group?.animations?.first as? CAKeyframeAnimation
        check(rotation?.keyTimes?.count == 5, "五秒匀速整圈只提交五个关键点")
        let plan = """
        {"version":1,"inputs":[0],"events":[],"code":[{"op":"input","args":[0]}],
         "layers":[{"base":[0,0,0,1,1],"bindings":[{"key":"opacity","id":0}]}]}
        """
        let command = """
        {"revision":1,"tracks":[{"value":0,"position":0,"direction":1,"duration":450,
         "spans":[{"start":300,"end":450,"from":0,"to":1,"curve":[0]}]}]}
        """
        check(MioMotionScene.attach(id: "delay", targets: MioMotionTargets([badge]), data: plan) &&
              MioMotionScene.update(id: "delay", data: command), "启动延迟联动")
        after(0.12) {
            let json = MioMotionScene.read(id: "delay", presentation: false)
            let report = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
            let t = (report?["positions"] as? [Double])?.first ?? 0
            self.check(t > 0 && t <= 300 && badge.alpha == 0, "停留时读回绝对进度，不提前改动透明度")
            self.check((spinner.layer.presentation()?.transform.m12 ?? 0) > 0, "整圈按正角度开始旋转")
        }
        after(0.60) {
            self.check(badge.alpha == 1, "联动唤醒后按时到站")
            MioMotionScene.detach(id: "delay")
            MioMotion.stop(id: "spin")
            badge.removeFromSuperview()
            spinner.removeFromSuperview()
        }
    }

    private func repeatAndCancel() {
        MioMotion.play(id: "yoyo", views: [a], data: data("yoyo")) { error in
            self.check(error.isEmpty && self.a.layer.transform.m41 == 30, "往返终点")
            self.completions += 1
        }
        after(0.10) {
            MioMotion.withoutActions {
                self.a.layer.transform = CATransform3DMakeTranslation(90, 0, 0)
                self.a.layer.opacity = 0.65
            }
        }
        after(0.42) {
            self.check(self.completions == 2, "往返结束")
            self.check(self.a.layer.opacity == 0.65 && self.a.layer.animation(forKey: "mio.motion.yoyo") == nil,
                       "往返交接保留其他通道的写入")
            MioMotion.play(id: "loop", views: [self.a], data: self.data("loop")) { error in
                self.check(!error.isEmpty, "停止循环不会触发自然结束")
                self.completions += 1
            }
        }
        after(0.8) {
            self.check(self.a.layer.animation(forKey: "mio.motion.loop") != nil, "循环跨过一轮")
            MioMotion.stop(id: "loop")
            MioMotion.stop(id: "loop")
            self.check(self.a.layer.animation(forKey: "other") != nil && self.completions == 3, "只清理自己的动画")
            MioMotion.play(id: "lost", views: [self.a, self.b], data: self.data("group")) { error in
                self.check(!error.isEmpty && self.b.layer.animation(forKey: "mio.motion.lost") == nil, "单层中断撤销整组")
                self.completions += 1
            }
        }
        after(0.9) { self.a.layer.removeAnimation(forKey: "mio.motion.lost") }
        after(1.1) {
            self.check(self.completions == 4, "无过期回调")
            self.checkHandoff()
        }
    }

    @objc private func samplePanel() {
        if let current = a.layer.presentation() {
            samples.append((current.transform.m11, current.opacity))
        }
    }

    private func checkHandoff() {
        let display = CADisplayLink(target: self, selector: #selector(samplePanel))
        a.alphaWrites.removeAll()
        MioMotion.play(id: "modal", views: [a], data: data("modal")) { error in
            self.check(error.isEmpty && self.a.layer.transform.m11 == 1 && self.a.layer.opacity == 1,
                       "入场回调前模型层已恢复终点")
            self.check(self.a.alphaWrites == [1, 0, 1], "入场和交接通过 UIView 更新玻璃宿主透明度")
            self.completions += 1
        }
        after(0.065) {
            // 模拟宿主在播放开始后才把起始样式写回。检查上屏的每帧，不能只看最后的值。
            MioMotion.withoutActions {
                self.a.layer.transform = CATransform3DMakeScale(1.18, 1.18, 1)
                self.a.alpha = 0
            }
            display.add(to: .main, forMode: .common)
        }
        after(0.54) {
            display.invalidate()
            let frames = self.samples
            let monotonic = zip(frames, frames.dropFirst()).allSatisfy { before, after in
                after.0 <= before.0 + 0.002 && after.1 >= before.1 - 0.002
            }
            self.check(frames.count > 3 && monotonic && frames.contains { $0.0 > 1.01 } &&
                       frames.last?.0 == 1 && frames.last?.1 == 1, "入场收尾没有单帧放大或闪隐")
            self.check(self.completions == 5 && self.a.layer.animation(forKey: "mio.motion.modal") == nil,
                       "末帧交接只完成一次并释放动画")
            self.drag()
        }
    }

    private func drag() {
        let payload = data("drag")
        let plan = try! JSONDecoder().decode(MotionDragPlan.self, from: Data(payload.utf8))
        let gesture = MioMotionDrag(id: "drag", host: host, views: [a, b], plan: plan)
        MioMotionDrag.listen { _, phase, _, _ in self.notifications.append(phase) }
        check(gesture.contact() == false, "按下等待方向")
        gesture.begin()
        gesture.move(2)
        check(a.layer.transform.m41 == 42 && b.layer.transform.m41 == -58 && notifications == ["start"], "同档连续联动")
        let pose = a.layer.transform
        check(pose.m42 == 14 && abs(pose.m11 - cos(Double.pi * 0.42) * 1.42) < 0.001 &&
              abs(a.layer.opacity - 0.42) < 0.001, "同一图层合成缩放、角度、透明度并保留未绑定的纵坐标")
        gesture.move(30)
        gesture.lift(600)
        check(notifications == ["start", "change", "release"], "松手通知")
        check(plan.release(70, velocity: 600, at: 0).to == 100, "速度投影和吸附")
        check(gesture.contact(), "滑行中重新抓取")
        gesture.move(48)
        let over = a.layer.transform.m41
        check(over > 100 && over < 112 && abs(b.layer.transform.m41 - (over - 100)) < 0.01, "边界阻尼")
        gesture.cancel()
        check(a.layer.transform.m41 == 70 && notifications.last == "cancel", "取消恢复抓取时的值")
        _ = gesture.contact()
        gesture.begin()
        gesture.move(70)
        gesture.lift(0)
        after(0.6) {
            self.check(self.a.layer.transform.m41 == 100 && self.notifications.filter { $0 == "complete" }.count == 1, "回弹精确落位")
            gesture.dispose()
            self.check(self.host.gestureRecognizers?.isEmpty != false, "移除手势监听")
            self.check(MioMotionDrag.attach(id: "later", host: self.host, views: [self.a, self.b], data: payload),
                       "重新绑定同一命中区域")
            MioMotionDrag.set(id: "later", value: 83)
            self.check(self.a.layer.transform.m41 == 80 && self.b.layer.transform.m41 == -20, "外部改值同步吸附")
            self.check(MioMotionDrag.detach(id: "later")?.doubleValue == 80 && MioMotionDrag.detach(id: "later") == nil,
                       "解除绑定交回位置，仅一次有效")
            self.linked()
        }
    }

    private func pipe() {
        let views = (0..<22).map { _ in UIView() }
        let id = "pipe"
        guard MioMotionScene.attach(id: id, targets: MioMotionTargets(views), data: data(id)) else {
            check(false, "挂载管道联动计划")
            return
        }
        defer { MioMotionScene.detach(id: id) }
        var digits = Set<Int>(), positions = Set<CGFloat>(), thumbs = Set<CGFloat>()
        for i in 0...50 {
            let ms = 1280 + i * 5
            let command = """
            {"revision":\(i+1),"tracks":[{"value":\(ms),"position":0,"duration":0,"direction":0,"spans":[]}]}
            """
            let updated = MioMotionScene.update(id: id, data: command)
            let frame = MioMotionScene.read(id: id, presentation: false)
            guard updated, let row = try? JSONSerialization.jsonObject(with: Data(frame.utf8)) as? [String: Any],
                  let step = (row["events"] as? [Int])?.first else {
                check(false, "管道原生帧与整数事件")
                return
            }
            digits.insert(step)
            thumbs.insert(views[0].layer.transform.m41)
            positions.insert(views[2].layer.transform.m41)
        }
        check(thumbs.count == 51 && positions.count == 51 && digits.count == 9,
              "同一管口慢移 51 个把手位置、51 个管道位置，只经过 9 个百分比")
        // 管口只平移，清晰和柔化两层的透明度绑定在每对字位上。
        let first = views[4], soft = views[5], third = views[8]
        check(first.layer.transform.m22 < third.layer.transform.m22 &&
              first.layer.transform.m22 == soft.layer.transform.m22 &&
              first.alpha < soft.alpha && abs(first.alpha + soft.alpha - 1) < 0.001 &&
              abs(views[12].layer.transform.m41 - views[2].layer.transform.m41 - 340) < 0.001,
              "左右相隔整条轨道，逐字挤压，实字与柔化字交替")
    }

    private func linked() {
        pipe()
        let id = "linked"
        var notices = [String]()
        MioMotionScene.listen { key, report in
            if key == id { notices.append(report) }
        }
        let payload = data("scene")
        check(!MioMotionScene.attach(id: id, targets: MioMotionTargets([a]), data: payload) &&
              !MioMotionScene.attach(id: id, targets: MioMotionTargets([a, a]), data: payload) &&
              !MioMotionScene.attach(id: id, targets: MioMotionTargets([a, b]), data: "{}"), "拒绝缺失、重复目标和无效指令")
        check(MioMotionScene.attach(id: id, targets: MioMotionTargets([a, b]), data: payload) &&
              a.layer.transform.m42 == 24 && a.layer.transform.m11 == 0.9 && b.alpha == 0, "联动初值同步提交")
        check(MioMotionScene.update(id: id, data: data("command3")) &&
              a.layer.transform.m42 == 12 && abs(a.layer.transform.m11 - 0.95) < 0.0001 && b.alpha == 0.25,
              "暂停并跳到半程，面板和遮罩按同一进度更新")
        check(!MioMotionScene.update(id: id, data: data("command2")) &&
              !MioMotionScene.update(id: id, data: "{}") && a.layer.transform.m42 == 12,
              "迟到命令和无效更新不覆盖暂停位置")
        after(0.16) {
            let read = MioMotionScene.read(id: id, presentation: true)
            let result = try? JSONSerialization.jsonObject(with: Data(read.utf8)) as? [String: Any]
            let frames = result?["presentation"] as? [[String: Any]]
            let matrix = frames?.first?["transform"] as? [Double]
            self.check(matrix?.count == 6 && matrix?.last == 12 &&
                       frames?.last?["opacity"] as? Double == 0.25 && notices.isEmpty,
                       "实际呈现层停在半程，读取不触发通知")
            self.check(MioMotionScene.update(id: id, data: self.data("command4")), "从暂停位置重新启动")
        }
        after(0.54) {
            self.check(notices.count == 1 && self.a.layer.transform.m42 == 0 && self.b.alpha == 0.5,
                       "恢复后精确落位，仅通知一次结束")
            MioMotionScene.detach(id: id)
            notices.removeAll()
            _ = MioMotionScene.attach(id: id, targets: MioMotionTargets([self.a, self.b]), data: payload)
            _ = MioMotionScene.update(id: id, data: self.data("command1"))
        }
        after(0.68) {
            let y = self.a.layer.transform.m42, alpha = self.b.alpha
            self.check(y > 0 && y < 24 && abs(24 - y - alpha * 48) < 0.001,
                       "每个显示帧共用一个进度，运行中 y=\(y), alpha=\(alpha)")
        }
        after(1.14) {
            self.check(notices.count == 2 && self.a.layer.transform.m42 == 0 && self.b.alpha == 0.5,
                       "整段播放仅回传越界、完成")
            let reports = notices.compactMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] }
            let stats = reports.last?["frameStats"] as? [String: Any]
            self.check(reports.first?["frameStats"] == nil && (stats?["intervals"] as? Int ?? 0) > 0 &&
                       (stats?["elapsedMs"] as? Double ?? 0) >= (stats?["longestMs"] as? Double ?? 1),
                       "显示回调间隔只随整组自然到站回传")
            MioMotionScene.detach(id: id)
            _ = MioMotionScene.attach(id: id, targets: MioMotionTargets([self.a, self.b]), data: payload)
            _ = MioMotionScene.update(id: id, data: self.data("command1"))
            MioMotionScene.detach(id: id)
            MioMotionScene.detach(id: id)
        }
        after(1.64) {
            self.check(MioMotionScene.read(id: id, presentation: false).isEmpty && notices.count == 2 &&
                       self.a.layer.transform.m42 == 24 && self.b.alpha == 0, "卸载后无存留帧、写入或通知")
            self.deck()
        }
    }

    private func deck() {
        let id = "pan", data = data("deck")
        let left = UIView(), right = UIView(), down = UIView()
        let views = [a, b, left, right, down]
        for view in [left, right, down] { host.addSubview(view) }
        var phases: [String] = []
        var chosen = -1
        MioMotionScene.listen { key, message in
            guard key == id, let row = try? JSONSerialization.jsonObject(with: Data(message.utf8)) as? [String: Any]
            else { return }
            let phase = row["phase"] as? String ?? ""
            phases.append(phase)
            if phase == "release" { chosen = row["index"] as? Int ?? -1 }
        }
        check(!MioMotionPan.attach(id: id, host: host, targets: MioMotionTargets(views), data: "{}") &&
              !MioMotionPan.attach(id: id, host: host, targets: MioMotionTargets([a]), data: data), "手势整组拒绝")
        check(MioMotionPan.attach(id: id, host: host, targets: MioMotionTargets(views), data: data) &&
              b.layer.transform.m42 == 11 && b.layer.transform.m11 == 0.955 && right.alpha == 0, "手势初值")
        guard let input = (host.gestureRecognizers?.first as? MotionContact)?.handler else {
            check(false, "手势安装")
            finish()
            return
        }
        check(input.contact(.zero, at: 0) == .pending && input.move(CGPoint(x: 2, y: 1), at: 0.01) == .pending,
              "手指抖动保留点击")
        _ = input.move(CGPoint(x: 80, y: 60), at: 0.08)
        check(a.layer.transform.m41 == 80 && a.layer.transform.m42 == 60 &&
              abs(a.layer.transform.m12 - sin(80.0 / 120 * 16 * Double.pi / 180)) < 0.0001 &&
              abs(b.layer.transform.m11 - 0.9925) < 0.0001 && right.alpha == 1 && down.alpha == 0,
              "斜拖同步平移、旋转、后卡缩放与方向")
        input.end(at: 0.09, cancelled: true)
        after(0.32) {
            self.check(phases == ["cancel"] && self.a.layer.transform.m41 == 0 && self.b.layer.transform.m42 == 11 &&
                       right.alpha == 0, "取消复位且无松手决策")
            _ = input.contact(.zero, at: 1)
            _ = input.move(CGPoint(x: -40, y: 20), at: 1.05)
            input.end(at: 1.06, cancelled: false)
            self.check(chosen == 3, "未越线走回弹分支")
            let x = self.a.layer.transform.m41
            self.check(input.contact(CGPoint(x: 20, y: 30), at: 1.07) == .accept, "回弹中重抓")
            _ = input.move(CGPoint(x: 24, y: 30), at: 1.09)
            self.check(self.a.layer.transform.m41 == x + 4, "重抓保留位移")
            _ = input.move(CGPoint(x: 140, y: 70), at: 1.11)
            self.check(right.alpha == 1 && down.alpha == 0, "右侧越界")
            _ = input.move(CGPoint(x: 140, y: 110), at: 1.13)
            self.check(down.alpha == 1 && right.alpha == 0 && phases == ["cancel", "release"],
                       "主方向切换不向业务逐帧发送消息")
            input.end(at: 1.14, cancelled: false)
            self.check(chosen == 2 && input.contact(.zero, at: 1.15) == .yield, "唯一向下决策且不重复抓取")
        }
        after(0.82) {
            self.check(phases == ["cancel", "release", "release", "settled"] &&
                       self.a.layer.transform.m41 == 80 && self.a.layer.transform.m42 == 380 &&
                       self.b.layer.transform.m11 == 1 && down.alpha == 0, "只结算新手势，保留未指定的轴")
            self.check(!MioMotionPan.read(id: id).isEmpty, "交回最后一帧")
            MioMotionPan.detach(id: id)
            self.check(MioMotionPan.read(id: id).isEmpty && self.host.gestureRecognizers?.isEmpty != false, "释放手势和时钟")
            self.follow()
        }
    }

    private func follow() {
        let id = "follow"
        let plan = data("follow")
        host.frame.size.width = 344
        b.layer.transform = CATransform3DIdentity
        let color = UIView(frame: b.bounds)
        b.addSubview(color)
        var events = [String]()
        var last: [String: Any] = [:]
        MioMotionScene.listen { key, message in
            guard key == id, let row = try? JSONSerialization.jsonObject(with: Data(message.utf8)) as? [String: Any]
            else { return }
            last = row
            events.append(row["phase"] as? String ?? "")
        }
        check(!MioMotionFollow.attach(id: id, host: host, views: [a, a], data: plan) &&
              MioMotionFollow.attach(id: id, host: host, views: [a, b], data: plan), "受控跟手只接受两个不同的目标")
        guard let input = (host.gestureRecognizers?.first as? MotionContact)?.handler else {
            check(false, "受控跟手安装")
            finish()
            return
        }
        func point(_ x: Double, _ y: Double = 0) -> CGPoint {
            host.convert(CGPoint(x: 22 + x, y: host.bounds.midY + y), to: nil)
        }
        // 模拟 Vapor 重新排版对外层变换的复位，填充子层仍需对齐在同一个位置。
        b.bounds.size = CGSize(width: 340, height: 28)
        color.frame = b.bounds
        b.layer.transform = CATransform3DIdentity
        check(abs(color.convert(CGPoint.zero, to: b).x + 120) < 0.0001, "轨道展开后填充仍对齐")
        _ = input.contact(point(180), at: 1)
        check(events == ["hold"] && input.move(point(180, 10), at: 1.03) == .yield &&
              events.last == "yield", "先纵向移动让出滚动")
        _ = input.contact(point(90), at: 2)
        input.end(at: 2.03, cancelled: false)
        check(events.last == "tap" && last["raw"] as? Double == 90, "空轨点击交给组件选值")
        _ = input.contact(point(180), at: 3)
        _ = input.move(point(174), at: 3.01)
        let start = events.count
        var exact = true
        for i in 1...120 {
            let x = 174.0 - Double(i <= 60 ? i : 120 - i) * 0.5
            _ = input.move(point(x), at: 3.01 + Double(i) * 0.008)
            exact = exact && abs(a.layer.transform.m41 - x) < 0.0001 && abs(color.convert(CGPoint.zero, to: b).x - x + 300) < 0.0001
        }
        let changes = events.count - start
        check(exact && changes == 20, "120 次半像素往返保持双层同步，仅回传 \(changes) 次换档")
        input.end(at: 4.02, cancelled: false)
        check(events.last == "release" && (last["speed"] as? Double ?? 0) > 0 &&
              (last["age"] as? Double ?? 0) > 45, "交回松手连续位置、方向和停留时间")
        _ = input.contact(point(174), at: 5)
        _ = input.move(point(325), at: 5.1)
        check(a.layer.transform.m41 == 300 && color.convert(CGPoint.zero, to: b).x == 0 &&
              (last["raw"] as? Double ?? 0) > 300, "越界量交给控件形变，填充停在边界")
        check(MioMotionFollow.sync(id: id, data: data("sync")) &&
              abs(a.layer.transform.m41 - 48) < 0.0001 && input.move(point(50), at: 5.15) == .yield,
              "外部改值打断当前手势")
        check(MioMotionFollow.sync(id: id, data: plan) && abs(a.layer.transform.m41 - 48) < 0.0001,
              "旧版本不能回写")
        MioMotionFollow.detach(id: id)
        check(host.gestureRecognizers?.isEmpty != false, "卸载跟手手势")
        host.frame.size.width = 63
        a.layer.transform = CATransform3DIdentity
        b.layer.sublayerTransform = CATransform3DIdentity
        events.removeAll()
        check(MioMotionFollow.attach(id: id, host: host, views: [a, b], data: data("toggle")) &&
              a.layer.sublayerTransform.m41 == 0 && b.layer.opacity == 0, "开关关闭时填充透明")
        if let recognizer = host.gestureRecognizers?.first as? MotionContact, let toggle = recognizer.handler {
            _ = toggle.contact(point(32), at: 6)
            check(recognizer.preferHighRate == true, "开关在触下时读取本次高刷偏好")
            toggle.end(at: 6.05, cancelled: false)
            check(events == ["hold", "release"], "整条开关均可轻点")
            _ = toggle.contact(point(0), at: 7)
            _ = toggle.move(point(11), at: 7.05)
            check(abs(a.layer.sublayerTransform.m41 - 9) < 0.001 && abs(b.layer.opacity - 0.5) < 0.001,
                  "开关滑钮按实际宽度移动，填充同步淡入")
            _ = toggle.move(point(30), at: 7.15)
            a.layer.transform = CATransform3DIdentity
            check(a.layer.sublayerTransform.m41 == 18 && b.layer.opacity == 1 && (last["raw"] as? Double ?? 0) > 22,
                  "滑钮重排后保持在端点，超出的位移交给弹性形变")
            toggle.end(at: 7.2, cancelled: true)
            check(events.last == "cancel", "开关取消交回组件")
        } else { check(false, "开关手势安装") }
        MioMotionFollow.detach(id: id)
        a.layer.sublayerTransform = CATransform3DIdentity
        b.layer.opacity = 1
        host.frame.size.width = 344
        axisFollow()
        livePipe()
    }

    private func axisFollow() {
        let plan = #"{"axis":"x-delta","revision":0,"length":1,"position":0,"step":1,"slop":5,"inset":0}"#
        let row = UIScrollView(frame: host.bounds)
        row.contentSize = CGSize(width: 1000, height: host.bounds.height)
        var styles = [String: String]()
        var writes = 0
        let targets = MioMotionTargets()
        targets.append(view: a, style: { key, css in
            styles[key] = css
            writes += 1
        })
        targets.append(view: row, scroll: { horizontal, value in
            if horizontal { row.contentOffset.x = CGFloat(value.doubleValue) }
        })
        var events = [String]()
        var last = [String: Any]()
        MioMotionScene.listen { key, json in
            guard let row = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
            last = row
            events.append(key == "axis" ? row["phase"] as? String ?? "" : "scene")
        }
        guard MioMotionFollow.attach(id: "axis", host: host, views: [host], data: plan),
              let input = (host.gestureRecognizers?.first as? MotionContact)?.handler,
              MioMotionScene.attach(id: "axisScene", targets: targets, data: data("scrollFollow")) else {
            MioMotionFollow.detach(id: "axis")
            check(false, "挂载单轴跟手与场景")
            return
        }
        func point(_ x: Double, _ y: Double = 0) -> CGPoint {
            host.convert(CGPoint(x: x, y: host.bounds.midY + y), to: nil)
        }
        _ = input.contact(point(200), at: 1)
        check(input.move(point(195), at: 1.01) == .pending && input.move(point(191, 10), at: 1.02) == .yield &&
              events == ["hold", "yield"], "未越阈值等待，纵向移动让给外层滚动")
        events.removeAll()
        _ = input.contact(point(200), at: 2)
        var exact = true
        for i in 6...150 {
            _ = input.move(point(200 - Double(i)), at: 2 + Double(i) * 0.008)
            exact = exact && abs(a.layer.transform.m41 + Double(i)) < 0.0001
            exact = exact && abs(row.contentOffset.x - Double(i)) < 0.0001
            let red = min(i, 128)
            exact = exact && styles["color"] == "rgba(\(red),0,0,1.0)"
            exact = exact && styles["background-color"] == "rgba(\(255 - red),255,255,1.0)"
            exact = exact && writes == 2 * (1 + red - 5)
        }
        check(exact && events == ["hold", "start"], "145 次跟手位移、颜色和反向滚动同步，无逐帧通知或重色写入")
        input.end(at: 3.25, cancelled: false)
        check(events.last == "release" && last["raw"] as? Double == -150 &&
              (last["speed"] as? Double ?? 0) < 0, "交回有符号位移及速度")
        _ = input.contact(point(100), at: 4)
        _ = input.move(point(120), at: 4.02)
        input.end(at: 4.04, cancelled: true)
        check(events.last == "cancel" && last["raw"] as? Double == 20 &&
              last["position"] as? Double == -130, "第二次手势分别交回本次和累计位移")
        MioMotionScene.detach(id: "axisScene")
        MioMotionFollow.detach(id: "axis")
        check(host.gestureRecognizers?.isEmpty != false, "解除单轴触点")
    }

    private func livePipe() {
        let id = "live", source = "source", payload = data("livePipe")
        let views = (0..<20).map { _ in UIView() }
        var steps = 0, reports = [[String: Any]]()
        MioMotionScene.listen { key, json in
            guard let row = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
            if key == source && row["phase"] as? String == "move" { steps += 1 }
            if key == id { reports.append(row) }
        }
        check(!MioMotionScene.attach(id: id, targets: MioMotionTargets(views), data: payload), "找不到手势时拒绝只读输入")
        guard MioMotionFollow.attach(id: source, host: host, views: [a, b], data: data("follow")),
              let input = (host.gestureRecognizers?.first as? MotionContact)?.handler,
              MioMotionScene.attach(id: id, targets: MioMotionTargets(views), data: payload) else {
            check(false, "挂载正式滑块联动")
            finish()
            return
        }
        func point(_ x: Double) -> CGPoint {
            host.convert(CGPoint(x: x + 22, y: host.bounds.midY), to: nil)
        }
        _ = input.contact(point(180), at: 10)
        _ = input.move(point(54), at: 10.2)
        steps = 0
        var exact = true, positions = Set<CGFloat>()
        for i in 0...50 {
            let x = 52 - Double(i) * 0.5
            _ = input.move(point(x), at: 10.21 + Double(i) * 0.008)
            let label = views[0].layer.transform.m41
            exact = exact && abs(a.layer.transform.m41 - x) < 0.001 && abs(label - (8 - (53 - x) * 1.25)) < 0.001
            positions.insert(label)
        }
        check(positions.count == 51 && exact && steps == 9 && reports.count == 1,
              "真实手势 51 个坐标同步推字，9 次跨档和 1 次接触管口通知")
        _ = input.move(point(26.5), at: 10.62)
        check(steps == 9 && reports.count == 2 && reports.last?["followPosition"] as? Double == 26.5 &&
              reports.last?["events"] as? [Bool] == [true, false, true, false], "同档跨过六成仍能启动吸附")
        check(MioMotionScene.update(id: id, data: data("liveSnap")), "一次接收阈值吸附的起点和目标")
        _ = input.move(point(34), at: 10.64)
        after(0.16) {
            self.check(abs(views[0].layer.transform.m41 + 47) < 0.001 && self.a.layer.transform.m41 == 34 &&
                       reports.last?["followPosition"] as? Double == 34, "向内折返不拉回已换边文字，时钟不覆盖触点")
            MioMotionScene.detach(id: id)
            _ = input.move(point(273), at: 10.82)
            self.check(abs(views[0].layer.transform.m41 + 47) < 0.001 && self.a.layer.transform.m41 == 273,
                       "解除联动后手势仍工作，旧读数停止写入")
            input.end(at: 10.84, cancelled: true)
            MioMotionFollow.detach(id: source)
            self.sweep()
        }
    }

    /// 只采一个像素，避免把图层几何验算与执行层复用同一个公式。
    private func pixel(_ layer: CALayer, x: CGFloat, channel: Int = 0) -> Int {
        var bytes = [UInt8](repeating: 0, count: 4)
        let space = CGColorSpace(name: CGColorSpace.sRGB)!
        let info = CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
        guard let ctx = CGContext(data: &bytes, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                                  space: space, bitmapInfo: info) else { return -1 }
        ctx.translateBy(x: -floor(layer.bounds.width * x), y: -floor(layer.bounds.midY))
        layer.render(in: ctx)
        return Int(bytes[channel])
    }

    private func sweep() {
        let drawn = InkView(frame: CGRect(x: 8, y: 50, width: 100, height: 20))
        drawn.isOpaque = false
        drawn.backgroundColor = .clear
        drawn.alpha = 0.4
        window?.rootViewController?.view.addSubview(drawn)
        drawn.setNeedsDisplay()
        drawn.layer.displayIfNeeded()
        let opening = CALayer()
        opening.frame = CGRect(x: 0, y: 0, width: 40, height: 20)
        opening.backgroundColor = UIColor.white.cgColor
        drawn.layer.mask = opening
        let attached = MioMotionGradient.attach(id: "capture", host: drawn, data: data("glyph"))
        if attached, let glyphs = drawn.layer.sublayers?.last?.mask {
            let samples = [0.05, 0.3, 0.6].map { pixel(glyphs, x: $0, channel: 3) }
            check(samples == [0, 255, 255] && drawn.layer.mask === opening && abs(drawn.alpha - 0.4) < 0.01,
                  "字形只包含笔画，不重复应用节点透明度与外部遮罩，alpha \(samples)")
        } else { check(false, "取得系统绘制字形") }
        MioMotionGradient.detach(id: "capture")
        drawn.removeFromSuperview()
        let text = UIView(frame: CGRect(x: 12, y: 90, width: 180, height: 40))
        let bar = UIView(frame: CGRect(x: 12, y: 140, width: 180, height: 6))
        text.isOpaque = false
        bar.backgroundColor = .blue
        window?.rootViewController?.view.addSubview(text)
        window?.rootViewController?.view.addSubview(bar)
        let ink = data("glyphId"), mask = data("maskId")
        let gradient = data("glyph"), alpha = data("mask")
        check(!MioMotionGradient.attach(id: ink, host: text, data: gradient) &&
              !MioMotionGradient.attach(id: ink, host: text, data: "{}"), "无字形或参数不全时保留原样")
        let external = CALayer()
        bar.layer.mask = external
        check(!MioMotionGradient.attach(id: mask, host: bar, data: alpha) && bar.layer.mask === external,
              "不接管已有的宿主遮罩")
        bar.layer.mask = nil
        let renderer = UIGraphicsImageRenderer(bounds: text.bounds)
        let bitmap = renderer.image { ctx in
            ("正在思考下一步" as NSString).draw(at: .zero, withAttributes: [.font: UIFont.systemFont(ofSize: 20)])
        }.cgImage!
        // 只借用小图检查物理像素上限，不让大尺寸宿主进入窗口。
        let large = UIView()
        large.isOpaque = false
        large.layer.contentsScale = 3
        large.layer.contents = bitmap
        for size in [CGSize(width: 2800, height: 20), CGSize(width: 1500, height: 1500)] {
            large.bounds.size = size
            check(!MioMotionGradient.attach(id: "large", host: large, data: gradient) &&
                  (large.layer.contents as AnyObject?) === bitmap, "超限时保留宿主字形 \(size)")
            MioMotionGradient.detach(id: "large")
        }
        large.bounds.size = text.bounds.size
        check(MioMotionGradient.attach(id: "large", host: large, data: gradient), "恢复正常尺寸后可挂载")
        large.bounds.size = .zero
        large.bounds.size = text.bounds.size
        check(MioMotionGradient.set(id: "large", progress: 0.5), "临时折叠不终止渐变")
        large.bounds.size = CGSize(width: 1500, height: 1500)
        check((large.layer.contents as AnyObject?) === bitmap && !MioMotionGradient.set(id: "large", progress: 0.7),
              "运行中放大越界，释放蒙版并交还原字形")
        MioMotionGradient.detach(id: "large")
        text.layer.contents = bitmap
        check(MioMotionGradient.attach(id: ink, host: text, data: gradient) &&
              MioMotionGradient.attach(id: mask, host: bar, data: alpha), "分别挂载文字和透明度遮罩")
        guard let glow = text.layer.sublayers?.last as? CAGradientLayer, let fade = bar.layer.mask as? CAGradientLayer else {
            check(false, "取得独立渐变图层")
            finish()
            return
        }
        check(glow.mask?.contents as AnyObject? === bitmap && text.layer.contents == nil && glow.frame == text.bounds,
              "沿用字形像素，原位图不叠画")
        let changed = renderer.image { _ in ("换文" as NSString).draw(at: .zero, withAttributes: [:]) }.cgImage!
        text.layer.contents = changed
        text.bounds.size.width = 210
        check(glow.mask?.contents as AnyObject? === changed && text.layer.contents == nil &&
              glow.mask?.bounds == text.bounds && glow.frame == text.bounds, "换文与尺寸更新后遮罩跟随字形")
        check(MioMotionGradient.set(id: ink, progress: 0.5) && glow.locations?[1] == 0.5 &&
              !MioMotionGradient.set(id: ink, progress: 2), "定位到光带中央并拒绝越界写入")
        _ = MioMotionGradient.set(id: ink, progress: 0)
        let frames = data("sweep")
        MioMotion.play(id: "wrong", views: [bar, text, text], data: frames) { error in
            self.check(!error.isEmpty && glow.animationKeys()?.isEmpty != false, "错配的宿主整组拒绝")
        }
        var ended = false
        MioMotion.play(id: "light", views: [text, bar, text], data: frames) { error in
            ended = true
            self.check(error.isEmpty, "渐变和同节点变换一起完成")
        }
        after(0.27) {
            let x = text.layer.presentation()?.transform.m41 ?? 0
            let spot = glow.presentation()?.locations?[1].doubleValue ?? -1
            let cover = fade.presentation()?.locations?[1].doubleValue ?? -2
            self.check(spot > 0.25 && spot < 0.75 && abs(spot - cover) < 0.025 &&
                       abs((spot - 0.25) * 240 - x) < 6, "实际色标同步 x=\(x)，笔画=\(spot)，遮罩=\(cover)")
        }
        after(0.82) {
            self.check(ended && glow.locations?[1] == 0.75 && fade.locations?[1] == 0.75 &&
                       text.layer.transform.m41 == 120, "渐变末帧与变换在同一轮交接")
            bar.layer.mask = external
            MioMotionGradient.detach(id: mask)
            MioMotionGradient.detach(id: ink)
            MioMotionGradient.detach(id: ink)
            self.check(text.layer.contents as AnyObject? === changed && glow.superlayer == nil &&
                       bar.layer.mask === external && !MioMotionGradient.set(id: ink, progress: 0),
                       "释放还原最新字形，保留外部接管的遮罩并拒绝迟到写入")
            bar.layer.mask = nil
            bar.layer.cornerRadius = 2
            self.check(MioMotionGradient.attach(id: "fill", host: bar, data: self.data("fill")) &&
                       MioMotionGradient.set(id: "fill", progress: 0.5), "背景参数联动")
            let fill = bar.layer.sublayers?.first as? CAGradientLayer
            let color = fill?.colors?.first as! CGColor
            self.check(fill?.cornerRadius == 2 && fill?.locations?[1] == 0.5 && abs(color.alpha - 128.0 / 255) < 0.001 &&
                       abs((fill?.startPoint.y ?? -1) - 0.5) < 0.001, "颜色透明度、水平投影、停靠点和圆角")
            MioMotionGradient.detach(id: "fill")
            let diagonal = MioMotionGradient.attach(id: "diagonal", host: bar, data: self.data("diagonal"))
            if diagonal, let layer = bar.layer.sublayers?.first {
                let samples = [0.05, 0.5, 0.95].map { self.pixel(layer, x: $0) }
                self.check(samples[0] < 90 && samples[1] > 210 && samples[2] < 90,
                           "长条 135° 渐变在两端为蓝，中间为红，红通道 \(samples)")
            } else { self.check(false, "挂载斜向渐变") }
            MioMotionGradient.detach(id: "diagonal")
            self.morph()
        }
    }

    /// 只在测试中用有序队列的空提交等待 GPU 写完，读取实际显示帧的覆盖率。
    private func coverage(_ paint: MioMotionMorph) -> [Float] {
        let fence = MotionGlyphMetal.shared!.queue.makeCommandBuffer()!
        fence.commit()
        fence.waitUntilCompleted()
        let pixels = paint.current.contents().assumingMemoryBound(to: SIMD2<Float>.self)
        return (0..<(256 * 128)).map { pixels[$0].y }
    }

    /// 取中线，区分连珠、圆点、胶囊与自定义的狭窄椭圆。
    private func runs(_ alpha: [Float]) -> [Int] {
        var widths = [Int]()
        var gap = true
        for x in 0..<256 {
            if alpha[64 * 256 + x] < 0.5 { gap = true; continue }
            if gap { widths.append(0); gap = false }
            widths[widths.count - 1] += 1
        }
        return widths
    }

    private func morph() {
        let view = UIView(frame: CGRect(x: 0, y: 0, width: 128, height: 64))
        host.addSubview(view)
        let id = data("digitsId")
        check(MotionGlyphMetal.shared != nil, "设备创建 Metal 管线")
        check(!MioMotionMorph.attach(id: id, host: view, data: "{}") &&
              !MioMotionMorph.attach(id: id, host: UIView(), data: data("digits")), "无效字形计划、未布局的宿主不挂载")
        guard MioMotionMorph.attach(id: id, host: view, data: data("digits")),
              let paint = MioMotionMorph.resolve(id, in: view) else {
            check(false, "挂载 Metal 文字层")
            finish()
            return
        }
        let original = coverage(paint)
        check(original.contains(1) && original.contains { $0 > 0 && $0 < 1 } &&
              original.prefix(256 * 10).allSatisfy { $0 == 0 }, "Core Text 上传灰阶字形，边距透明")
        check(!MioMotionMorph.set(id: id, value: 2, blur: 0) &&
              !MioMotionMorph.retarget(id: id, text: "1000"), "拒绝越界进度和变长数字")
        check(MioMotionMorph.set(id: id, value: 0.5, blur: 4) && paint.blur == 4 &&
              runs(coverage(paint)).count == 1, "连珠为一整块并叠加前景虚化")
        check(MioMotionMorph.set(id: id, value: 0, blur: -1) && paint.blur == 4 &&
              coverage(paint) == original, "独立写进度保持虚化，端点与原字逐像素一致")
        check(MioMotionMorph.set(id: id, value: -1, blur: 0), "可独立关闭虚化")
        let began = CACurrentMediaTime()
        MioMotion.play(id: "morph", views: [view, view], data: data("morph")) { error in
            self.check(error.isEmpty && paint.value == 1 && paint.blur == 0 && view.layer.transform.m41 == 40 &&
                       self.coverage(paint) != original, "同宿主混排 CA 与 Metal 一起到达末帧")
            self.morphInteraction(view, paint, id)
        }
        after(0.235) {
            let elapsed = Int((CACurrentMediaTime() - began) * 1000)
            let moving = view.layer.animation(forKey: "mio.motion.morph") != nil
            self.check(paint.value > 0.1 && paint.value < 0.9 && paint.blur > 3 &&
                       moving, "两条文字轨道与位移共享媒体时钟 \(elapsed)ms value=\(paint.value) blur=\(paint.blur) CA=\(moving)")
        }
    }

    private func morphInteraction(_ view: UIView, _ paint: MioMotionMorph, _ id: String) {
        MioMotion.play(id: "morphYoyo", views: [view], data: data("morphYoyo")) { error in
            self.check(error.isEmpty && paint.value == 0, "往返末帧回到起点")
            self.check(!MioMotionScene.attach(id: "wrong", targets: MioMotionTargets([self.b]), data: self.data("morphScene")) &&
                       MioMotionScene.attach(id: "letters", targets: MioMotionTargets([view]), data: self.data("morphScene")) &&
                       paint.value == 0.25 && paint.blur == 2 && view.layer.transform.m41 == 20,
                       "联动合并同一宿主并拒绝错配的文字层")
            MioMotionScene.detach(id: "letters")
            self.check(MioMotionPan.attach(id: "letters", host: view, targets: MioMotionTargets([view]), data: self.data("morphPan")),
                       "安装文字手势联动")
            let input = (view.gestureRecognizers?.first as? MotionContact)?.handler
            _ = input?.contact(.zero, at: 0)
            _ = input?.move(CGPoint(x: 40, y: 0), at: 0.1)
            self.check(paint.value == 0.5 && paint.blur == 2, "拖动中只接管融合进度")
            input?.end(at: 0.11, cancelled: false)
            MioMotionPan.detach(id: "letters")
            _ = paint.draw(0.71, 2)
            let before = self.coverage(paint)
            self.check(MioMotionMorph.retarget(id: id, text: "789") && paint.value == 0 && paint.blur == 2 &&
                       self.coverage(paint) == before, "中途换目标复用当前轮廓，逐像素无跳变")
            self.check(paint.draw(1, 0) && self.coverage(paint) != before, "新目标正常到达终点")
            MioMotionMorph.detach(id: id)
            MioMotionMorph.detach(id: id)
            self.check(view.layer.sublayers?.isEmpty != false && !paint.draw(0, 0) &&
                       !MioMotionMorph.set(id: id, value: 0, blur: 0), "释放后拒绝迟到的绘制")
            self.morphShapes(view)
        }
    }

    private func morphShapes(_ view: UIView) {
        for name in ["dots", "capsule", "custom", "fade"] {
            guard MioMotionMorph.attach(id: name, host: view, data: data(name)),
                  let paint = MioMotionMorph.resolve(name, in: view) else {
                check(false, "挂载 " + name)
                continue
            }
            let start = coverage(paint)
            _ = paint.draw(name == "custom" ? 0.35 : 0.5, 0)
            let frame = coverage(paint), widths = runs(frame)
            switch name {
            case "dots": check(widths.count == 3, "圆点分为三块")
            case "capsule": check(widths.count == 1 && widths[0] > 140, "胶囊横跨三个字位")
            case "custom":
                _ = paint.draw(0.65, 0)
                check(widths.count == 1 && widths[0] < 32 && (runs(coverage(paint)).first ?? 0) > 140,
                      "依次通过自定义椭圆和胶囊")
            default:
                _ = paint.draw(1, 0)
                let end = coverage(paint)
                check(start != end && frame.indices.allSatisfy { abs(frame[$0] - (start[$0] + end[$0]) / 2) < 0.001 },
                      "交叉淡化直接混合覆盖率")
            }
            MioMotionMorph.detach(id: name)
        }
        finish()
    }

    private func finish() {
        print(errors == 0 ? "MIO_MOTION_OK" : "MIO_MOTION_FAILED")
        fflush(stdout)
        exit(0)
    }
}
