import UIKit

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
        after(0.4) { self.play() }
        after(10) { print("MIO_MOTION_TIMEOUT"); exit(2) }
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

    private func play() {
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
            print(self.errors == 0 ? "MIO_MOTION_OK" : "MIO_MOTION_FAILED")
            fflush(stdout)
            exit(0)
        }
    }
}
