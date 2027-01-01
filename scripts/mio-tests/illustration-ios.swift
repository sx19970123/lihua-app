import UIKit

@main
final class IllustrationTests: UIResponder, UIApplicationDelegate {}

@objc(IllustrationScene)
final class IllustrationScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let host = UIViewController()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let window = UIWindow(windowScene: scene as! UIWindowScene)
        window.rootViewController = host
        window.makeKeyAndVisible()
        self.window = window
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.test() }
    }

    /// 取真实 UIView 内容，透明画面应无笔画。使用确定的目标比例以便多设备比较。
    private func pixels(_ view: UIView) -> (count: Int, center: UInt32) {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 2
        view.layer.displayIfNeeded()
        let result = UIGraphicsImageRenderer(size: view.bounds.size, format: format).image { context in
            view.layer.render(in: context.cgContext)
        }
        let image = result.cgImage!
        let ctx = CGContext(data: nil, width: 720, height: 448, bitsPerComponent: 8, bytesPerRow: 2880,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: 720, height: 448))
        let buffer = ctx.data!.assumingMemoryBound(to: UInt8.self)
        var count = 0
        for i in stride(from: 3, to: 720 * 448 * 4, by: 4) where buffer[i] > 32 { count += 1 }
        let offset = 4 * (224 * 720 + 360)
        return (count, UInt32(buffer[offset]) << 16 | UInt32(buffer[offset+1]) << 8 | UInt32(buffer[offset+2]))
    }

    /// 文件由组件实际解析生成，检查末帧、回退定位与同 id 重建。
    private func make(_ name: String) -> UIView {
        let url = Bundle.main.url(forResource: name, withExtension: "json")!
        let data = try! String(contentsOf: url, encoding: .utf8)
        let view = MioIllustration.make(id: name, data: data)!
        precondition(MioIllustration.make(id: name, data: data) == nil)
        view.frame = CGRect(x: 0, y: 120, width: 360, height: 224)
        host.view.addSubview(view)
        return view
    }

    private func test() {
        precondition(MioIllustration.make(id: "invalid", data: "{}") == nil)
        for name in ["done", "security", "shapes"] {
            let view = make(name)
            // 只拉长一边，检查实际绘制层的像素倍率，避免测试本身创建大位图。
            let original = view.bounds
            view.bounds.size = CGSize(width: 6000, height: 12)
            view.layoutIfNeeded()
            precondition(view.layer.contentsScale > 0 && view.layer.contentsScale * 6000 <= 4096.001,
                         "超长插画仍按屏幕倍率分配")
            view.bounds = original
            view.layoutIfNeeded()
            precondition(view.contentScaleFactor == view.traitCollection.displayScale)
            func seek(_ time: NSNumber) -> Int {
                precondition(MioIllustration.update(id: name, seconds: time, rate: 0, loop: false))
                return pixels(view).count
            }
            let first = seek(0), middle = seek(0.8), end = seek(1.6)
            print(name, first, middle, end)
            if name == "shapes" {
                precondition(first > 50000 && end > 50000 && pixels(view).center == 0x06AB91)
            } else {
                precondition(first == 0 && middle > 0 && end > 14000 && middle < end)
            }
            precondition(seek(0.8) == middle && seek(0) == first)
            MioIllustration.detach(id: name)
            precondition(!MioIllustration.update(id: name, seconds: 0, rate: 1, loop: false))
            view.removeFromSuperview()
        }
        let view = make("done")
        precondition(MioIllustration.update(id: "done", seconds: 1.59, rate: 0.5, loop: true))
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            let loop = self.pixels(view).count
            precondition(loop > 0 && loop < 10000)
            precondition(MioIllustration.update(id: "done", seconds: 1.59, rate: 2, loop: false))
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                precondition(self.pixels(view).count > 14000)
                MioIllustration.detach(id: "done")
                print("MIO_ILLUSTRATION_OK")
                exit(0)
            }
        }
    }
}
