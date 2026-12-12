import UIKit

/**
 * 系统滚轮：UIPickerView 铺满元素的原生视图，可含多列；行文案、行首图标、行高、字号与文字颜色由调用方下发，
 * 渐隐与选中条处的折射交给系统。系统标题的字号是定值，所以字号靠整轮等比缩放实现：
 * 行高按同一比例换算后交给系统；行首图标取内置图标库的字形画成图片放进系统标题，随标题一起缩放
 */
public class MioWheel: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
    // 元素 id → 实例
    private static var wheels: [String: MioWheel] = [:]
    // 系统标题的字号；系统改了这个值，各档字号会跟着偏移
    private static let systemFontSize: CGFloat = 21
    // 行首图标比字号大的量，与按钮、分段器的行内图标一致
    private static let iconEmBonus: CGFloat = 3
    // 内置图标字库被运行时登记后用的字体名
    private static let iconFontName = "LihuaUIIconsR3-Regular"
    // 运行时可能延迟登记字体，首次就绪后保留字库。
    private static var iconFont: CGFont?
    // 字库没就绪时补找的次数与间隔
    private static let iconFontRetries = 3
    private static let iconFontRetryDelay: TimeInterval = 0.5
    // 字形图片，键 = 字形 / 字号 / 颜色
    private static let iconImages: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.countLimit = 128
        return cache
    }()
    // 同一轮内找不到字体时，后续行共用结果，等待下一次重试。
    private static var nextFontLookup: TimeInterval = 0

    let picker = UIPickerView()
    // 各列文案首尾相接
    private var labels: [String] = []
    // 各行行首图标在内置图标字库中的字形，与 labels 一一对应；空串表示没有图标
    private var icons: [String] = []
    private var counts: [Int] = []
    // 禁用行在 labels 中的下标
    private var disabled: Set<Int> = []
    // 各列当前行下标
    private var selected: [Int] = []
    // 交给系统的行高：都已按缩放比例放大
    private var rowHeight: CGFloat = 44
    private var iconEm: CGFloat = 0
    // 整轮缩放比例：系统字号 × 它 = 调用方要的字号
    private var scale: CGFloat = 1
    private var colorText: UIColor = UIColor.label
    private var colorDisabled: UIColor = UIColor.tertiaryLabel
    // 按缩放比例定宽高的两条约束：比例变了要重建
    private var widthConstraint: NSLayoutConstraint?
    private var heightConstraint: NSLayoutConstraint?
    // 铺满宿主时用的比例
    private var fittedScale: CGFloat = 0
    // 字库没就绪时等着补找的任务，以及已经补找的次数
    private var iconRefresh: DispatchWorkItem?
    private var iconRefreshTries = 0
    private let onChange: (NSNumber, NSNumber) -> Void

    /**
     * 挂滚轮（替换已有）：labels 为各列文案首尾相接，icons 为各行行首图标在内置图标字库中的字形（空串表示没有图标），
     * counts 为各列行数，disabled 为禁用行在 labels 中的下标，selected 为各列当前行下标；
     */
    public static func attachSwift(id: String, host: UIView, labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, selected: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String, onChange: @escaping (NSNumber, NSNumber) -> Void) {
        let work = { () -> Void in
            MioWheel.wheels[id]?.detach()
            let wheel = MioWheel(onChange: onChange)
            MioWheel.wheels[id] = wheel
            wheel.apply(labels: labels, icons: icons, counts: counts, disabled: disabled, rowHeight: rowHeight, fontSize: fontSize, colorText: colorText, colorDisabled: colorDisabled)
            wheel.selected = MioWheel.clamp(selected, counts: wheel.counts)
            host.addSubview(wheel.picker)
            wheel.fit(host: host)
            wheel.showSelection(animated: false)
        }
        MioWheel.onMain(work)
    }

    /**
     * 整体更新行、行高、字号与文字颜色，并停回 selected 指定的行（无动画）
     */
    public static func updateSwift(id: String, labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, selected: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String) {
        let work = { () -> Void in
            guard let wheel = MioWheel.wheels[id] else {
                return
            }
            wheel.apply(labels: labels, icons: icons, counts: counts, disabled: disabled, rowHeight: rowHeight, fontSize: fontSize, colorText: colorText, colorDisabled: colorDisabled)
            wheel.selected = MioWheel.clamp(selected, counts: wheel.counts)
            if let host = wheel.picker.superview {
                wheel.fit(host: host)
            }
            wheel.iconRefreshTries = 0
            wheel.picker.reloadAllComponents()
            wheel.showSelection(animated: false)
        }
        MioWheel.onMain(work)
    }

    /**
     * 让某一列滚到指定行
     */
    public static func selectSwift(id: String, column: NSNumber, index: NSNumber, animated: Bool) {
        let work = { () -> Void in
            guard let wheel = MioWheel.wheels[id],
                  column.intValue >= 0,
                  column.intValue < wheel.counts.count,
                  wheel.counts[column.intValue] > 0 else {
                return
            }
            wheel.move(column: column.intValue, to: index.intValue)
            wheel.picker.selectRow(wheel.selected[column.intValue], inComponent: column.intValue, animated: animated)
        }
        MioWheel.onMain(work)
    }

    /**
     * 摘掉元素上的滚轮
     */
    public static func detachSwift(id: String) {
        let work = { () -> Void in
            MioWheel.wheels[id]?.detach()
            MioWheel.wheels.removeValue(forKey: id)
        }
        MioWheel.onMain(work)
    }

    private init(onChange: @escaping (NSNumber, NSNumber) -> Void) {
        self.onChange = onChange
        super.init()
        picker.dataSource = self
        picker.delegate = self
        picker.backgroundColor = UIColor.clear
    }

    private func detach() {
        iconRefresh?.cancel()
        iconRefresh = nil
        picker.removeFromSuperview()
    }

    /**
     * 字库还没就绪时稍后重取一遍各行标题：运行时登记字体是异步的，刚挂上就取字形可能取不到。
     * 补找几次仍没有就作罢，等下次整体更新
     */
    private func scheduleIconRefresh() {
        guard iconRefresh == nil, iconRefreshTries < MioWheel.iconFontRetries else {
            return
        }
        iconRefreshTries += 1
        let work = DispatchWorkItem { [weak self] in
            guard let wheel = self else {
                return
            }
            wheel.iconRefresh = nil
            if MioWheel.loadIconFont() != nil {
                wheel.picker.reloadAllComponents()
            } else {
                wheel.scheduleIconRefresh()
            }
        }
        iconRefresh = work
        DispatchQueue.main.asyncAfter(deadline: .now() + MioWheel.iconFontRetryDelay, execute: work)
    }

    private func apply(labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String) {
        self.labels = labels
        self.icons = icons
        self.counts = counts.map { max(0, $0.intValue) }
        self.disabled = Set(disabled.map { $0.intValue })
        let requested = fontSize.doubleValue
        let size = requested.isFinite && requested > 0 ? CGFloat(requested) : MioWheel.systemFontSize
        // 比例限在合理范围：宿主很小或字号传错时不至于把滚轮放到离谱
        scale = min(3, max(0.25, size / MioWheel.systemFontSize))
        // 图标视觉上比字号大一点；与行高一样，交给系统前先按比例放大
        iconEm = (size + MioWheel.iconEmBonus) / scale
        let height = rowHeight.doubleValue
        self.rowHeight = (height.isFinite && height > 0 ? CGFloat(height) : 44) / scale
        self.colorText = MioWheel.color(colorText, fallback: UIColor.label)
        self.colorDisabled = MioWheel.color(colorDisabled, fallback: UIColor.tertiaryLabel)
    }

    /**
     * 按缩放比例铺满宿主：滚轮本身放大到宿主的若干倍，再整体缩小回去，铺满后视觉尺寸正好等于宿主
     */
    private func fit(host: UIView) {
        guard fittedScale != scale || widthConstraint == nil else {
            return
        }
        if widthConstraint == nil {
            picker.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                picker.centerXAnchor.constraint(equalTo: host.centerXAnchor),
                picker.centerYAnchor.constraint(equalTo: host.centerYAnchor)
            ])
        }
        picker.transform = CGAffineTransform(scaleX: scale, y: scale)
        NSLayoutConstraint.deactivate([widthConstraint, heightConstraint].compactMap { $0 })
        let width = picker.widthAnchor.constraint(equalTo: host.widthAnchor, multiplier: 1 / scale)
        let height = picker.heightAnchor.constraint(equalTo: host.heightAnchor, multiplier: 1 / scale)
        NSLayoutConstraint.activate([width, height])
        widthConstraint = width
        heightConstraint = height
        fittedScale = scale
    }

    private func move(column: Int, to row: Int) {
        guard column < selected.count else {
            return
        }
        selected[column] = counts[column] > 0 ? max(0, min(row, counts[column] - 1)) : 0
    }

    private func showSelection(animated: Bool) {
        for column in counts.indices where counts[column] > 0 {
            picker.selectRow(selected[column], inComponent: column, animated: animated)
        }
    }

    private func offset(of column: Int) -> Int {
        var start = 0
        for index in 0..<max(0, min(column, counts.count)) {
            start += counts[index]
        }
        return start
    }

    private static func clamp(_ selected: Array<NSNumber>, counts: [Int]) -> [Int] {
        return counts.indices.map { column in
            let index = column < selected.count ? selected[column].intValue : 0
            return max(0, min(index, counts[column] - 1))
        }
    }

    private static func color(_ hex: String, fallback: UIColor) -> UIColor {
        var text = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.hasPrefix("#") {
            text.removeFirst()
        }
        guard text.count == 6, let value = UInt32(text, radix: 16) else {
            return fallback
        }
        return UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255,
            green: CGFloat((value >> 8) & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }

    /**
     * 取内置图标字库：运行时已登记这份字体就直接用，否则到 uni-app x 的资源目录里找字体文件——
     * 发行时在应用包里，运行到基座时在沙盒的文稿目录里。都没有就先当没有，下次取字形再找
     */
    private static func loadIconFont() -> CGFont? {
        if let font = iconFont {
            return font
        }
        let now = ProcessInfo.processInfo.systemUptime
        guard now >= nextFontLookup else { return nil }
        nextFontLookup = now + iconFontRetryDelay
        if let font = UIFont(name: iconFontName, size: systemFontSize) {
            iconFont = CTFontCopyGraphicsFont(font as CTFont, nil)
            return iconFont
        }
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        let roots = [Bundle.main.bundleURL.appendingPathComponent("uni-app-x"), documents?.appendingPathComponent("uni-app-x")].compactMap { $0 }
        for root in roots {
            guard let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil) else {
                continue
            }
            for case let file as URL in files
            where file.pathExtension == "ttf" && file.lastPathComponent.hasPrefix("lihua-ui-icons") {
                if let provider = CGDataProvider(url: file as CFURL), let font = CGFont(provider) {
                    iconFont = font
                    return font
                }
            }
        }
        return nil
    }

    /**
     * 把字库里的一个字形画成图片：画布取字形外接框，整块用指定颜色填充。
     * 画布按缩放前的尺寸出图，整轮缩小后仍然清晰
     */
    private static func glyphImage(_ char: UniChar, size: CGFloat, color: UIColor, scale: CGFloat) -> UIImage? {
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        var alpha: CGFloat = 0
        _ = color.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        let key = "\(char)/\(size)/\(red)/\(green)/\(blue)/\(alpha)/\(scale)" as NSString
        if let image = iconImages.object(forKey: key) {
            return image
        }
        guard let font = loadIconFont() else {
            return nil
        }
        let ctFont = CTFontCreateWithGraphicsFont(font, size, nil, nil)
        var characters = [char]
        var glyphs = [CGGlyph(0)]
        guard CTFontGetGlyphsForCharacters(ctFont, &characters, &glyphs, 1),
              let path = CTFontCreatePathForGlyph(ctFont, glyphs[0], nil) else {
            return nil
        }
        let box = path.boundingBoxOfPath
        let height = ceil(box.height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = false
        let image = UIGraphicsImageRenderer(size: CGSize(width: ceil(box.width), height: height), format: format).image { context in
            let cg = context.cgContext
            // 画布原点在左上、y 向下，字形路径是 y 向上：先翻回来再画
            cg.translateBy(x: 0, y: height)
            cg.scaleBy(x: 1, y: -1)
            cg.translateBy(x: -box.minX, y: -box.minY)
            cg.addPath(path)
            cg.setFillColor(color.cgColor)
            cg.fillPath()
        }
        iconImages.setObject(image, forKey: key)
        return image
    }

    // 统一在主线程执行：挂载、更新、摘除按调用顺序生效
    private static func onMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }

    public func numberOfComponents(in pickerView: UIPickerView) -> Int {
        return counts.count
    }

    public func pickerView(_ pickerView: UIPickerView, numberOfRowsInComponent component: Int) -> Int {
        return component < counts.count ? counts[component] : 0
    }

    public func pickerView(_ pickerView: UIPickerView, rowHeightForComponent component: Int) -> CGFloat {
        return rowHeight
    }

    /**
     * 行文字交给系统标题绘制：只给文案与颜色，字号由系统定（再随整轮缩放）
     */
    public func pickerView(_ pickerView: UIPickerView, attributedTitleForRow row: Int, forComponent component: Int) -> NSAttributedString? {
        guard component < counts.count, row >= 0, row < counts[component] else {
            return nil
        }
        return title(at: offset(of: component) + row)
    }

    /**
     * 一行的标题：带图标时把字形图片接在文案前面，与文字同色，垂直方向对齐文字的大写字高
     */
    private func title(at flat: Int) -> NSAttributedString {
        guard flat < labels.count else {
            return NSAttributedString(string: "")
        }
        let color = disabled.contains(flat) ? colorDisabled : colorText
        let text = NSAttributedString(string: labels[flat], attributes: [.foregroundColor: color])
        guard flat < icons.count, let scalar = icons[flat].unicodeScalars.first, scalar.value > 0, scalar.value <= 0xFFFF else {
            return text
        }
        guard MioWheel.loadIconFont() != nil else {
            // 这一行该有图标、字库却还没就绪：稍后重取一遍各行标题，把图标补上
            scheduleIconRefresh()
            return text
        }
        guard let image = MioWheel.glyphImage(UniChar(scalar.value), size: iconEm, color: color, scale: picker.traitCollection.displayScale) else {
            return text
        }
        let attachment = NSTextAttachment()
        attachment.image = image
        attachment.bounds = CGRect(
            x: 0,
            y: (UIFont.systemFont(ofSize: MioWheel.systemFontSize).capHeight - image.size.height) / 2,
            width: image.size.width,
            height: image.size.height
        )
        let line = NSMutableAttributedString(attachment: attachment)
        line.append(NSAttributedString(string: " "))
        line.append(text)
        return line
    }

    public func pickerView(_ pickerView: UIPickerView, didSelectRow row: Int, inComponent component: Int) {
        guard component < counts.count, component < selected.count, row >= 0, row < counts[component] else {
            return
        }
        // 没换行（比如拖了一下又拨回原行）不用上报
        guard selected[component] != row else {
            return
        }
        move(column: component, to: row)
        onChange(NSNumber(value: component), NSNumber(value: row))
    }
}
