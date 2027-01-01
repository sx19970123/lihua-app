import UIKit
import CoreText

/// 仅绘制指定字体中的单个字形。内置字体也可从应用或调试基座的资源中直接读取。
public enum MioNativeIcon {
    private static let builtin = "LihuaUIIconsR3-Regular"
    private static let lock = NSLock()
    private static var fonts: [String: CGFont] = [:]
    private static var nextLookup: TimeInterval = 0
    // 只记住成功的字形。字体稍后登记时，前一次失败不会阻止再次校验。
    private static let supported: NSCache<NSString, NSNumber> = {
        let cache = NSCache<NSString, NSNumber>()
        cache.countLimit = 256
        return cache
    }()
    private static let images: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.countLimit = 128
        // 同一组图标可能包含多种字号、颜色和屏幕倍率，按实际位图大小控制缓存。
        cache.totalCostLimit = 16 * 1024 * 1024
        return cache
    }()

    /// 自定义字体只查已登记的名称，避免把同一编码误画成其他字体的图标。
    private static func font(named name: String) -> CGFont? {
        lock.lock()
        defer { lock.unlock() }
        if let cached = fonts[name] { return cached }
        let registered = UIFont(name: name, size: 16) ??
            UIFont.fontNames(forFamilyName: name).first.flatMap { UIFont(name: $0, size: 16) }
        if let registered {
            let font = CTFontCopyGraphicsFont(registered as CTFont, nil)
            fonts[name] = font
            return font
        }
        let now = ProcessInfo.processInfo.systemUptime
        guard name == builtin, now >= nextLookup else { return nil }
        nextLookup = now + 0.5
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        for base in [Bundle.main.bundleURL, documents].compactMap({ $0 }) {
            let root = base.appendingPathComponent("uni-app-x")
            guard let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil) else { continue }
            for case let file as URL in files
            where file.pathExtension == "ttf" && file.lastPathComponent.hasPrefix("lihua-ui-icons") {
                if let provider = CGDataProvider(url: file as CFURL), let font = CGFont(provider),
                   font.postScriptName as String? == builtin {
                    fonts[name] = font
                    return font
                }
            }
        }
        return nil
    }

    /// 兼容内置单字符和自定义的 [字体名, 字符]，保留 UTF-16 代理对。
    private static func path(_ token: String, size: CGFloat) -> CGPath? {
        let name: String
        let glyph: String
        if token.unicodeScalars.count == 1 {
            name = builtin
            glyph = token
        } else {
            guard let pair = try? JSONDecoder().decode([String].self, from: Data(token.utf8)),
                  pair.count == 2, pair[1].unicodeScalars.count == 1 else { return nil }
            name = pair[0]
            glyph = pair[1]
        }
        guard let font = font(named: name) else { return nil }
        let face = CTFontCreateWithGraphicsFont(font, size, nil, nil)
        let chars = Array(glyph.utf16)
        var ids = [CGGlyph](repeating: 0, count: chars.count)
        guard CTFontGetGlyphsForCharacters(face, chars, &ids, chars.count),
              let id = ids.first(where: { $0 != 0 }),
              let path = CTFontCreatePathForGlyph(face, id, nil), !path.boundingBoxOfPath.isEmpty else { return nil }
        return path
    }

    /// 在挂载前检查外部字体，不为整份长列表预先创建图片。
    public static func canRender(_ icons: [String]) -> Bool {
        for token in Set(icons) where !token.isEmpty {
            let key = token as NSString
            if supported.object(forKey: key) != nil { continue }
            guard path(token, size: 16) != nil else { return false }
            supported.setObject(true, forKey: key)
        }
        return true
    }

    /// 按字形边界裁切透明画布。菜单与分段器可将返回图作为模板，滚轮使用显式颜色。
    public static func image(_ token: String, size: CGFloat, color: UIColor = .black, scale: CGFloat) -> UIImage? {
        guard !token.isEmpty, size.isFinite, size > 0, scale.isFinite, scale > 0 else { return nil }
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard color.getRed(&r, green: &g, blue: &b, alpha: &a) else { return nil }
        let key = "\(token)/\(size)/\(r)/\(g)/\(b)/\(a)/\(scale)" as NSString
        if let cached = images.object(forKey: key) { return cached }
        guard let path = path(token, size: size) else { return nil }
        let bounds = path.boundingBoxOfPath
        let canvas = CGSize(width: ceil(bounds.width), height: ceil(bounds.height))
        guard canvas.width * scale <= 2048, canvas.height * scale <= 2048 else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = false
        let image = UIGraphicsImageRenderer(size: canvas, format: format).image { context in
            let cg = context.cgContext
            cg.translateBy(x: 0, y: canvas.height)
            cg.scaleBy(x: 1, y: -1)
            cg.translateBy(x: -bounds.minX, y: -bounds.minY)
            cg.addPath(path)
            cg.setFillColor(color.cgColor)
            cg.fillPath()
        }
        if let pixels = image.cgImage {
            images.setObject(image, forKey: key, cost: pixels.bytesPerRow * pixels.height)
        }
        return image
    }
}
