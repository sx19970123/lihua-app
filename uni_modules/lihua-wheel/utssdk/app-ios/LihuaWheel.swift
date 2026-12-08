import UIKit

/**
 * 系统滚轮：UIPickerView 铺满元素的原生视图，可含多列；行文案、行首图标、行高、字号、文字颜色与选中条圆角由调用方下发，
 * 渐隐与选中条处的折射交给系统。系统标题的字号是定值，所以字号靠整轮等比缩放实现：
 * 行高与选中条圆角按同一比例换算后交给系统；行首图标取内置图标库的字形画成图片放进系统标题，随标题一起缩放。
 * 单列且选中行文字放不下时，停稳后由盖在选中条上的一层把它滚起来（跑马灯），系统里这一行的标题同时清空
 */
public class LihuaWheel: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
    // 元素 id → 实例
    private static var wheels: [String: LihuaWheel] = [:]
    // 系统标题的字号；系统改了这个值，各档字号会跟着偏移
    private static let systemFontSize: CGFloat = 21
    // 系统给选中条里那份标题用的字号，比外面的大；系统改了它，跑马灯的文字会和旁边的行对不上
    private static let lensFontSize: CGFloat = 23.5
    // 系统给每行标题左右各留的空白（缩放前）；选中条里那份标题的宽 = 滚轮宽 − 它的两倍
    private static let titleInset: CGFloat = 55.0 / 3
    // 跑马灯的滚动速度与两份文案之间的空白，单位为 pt（整轮缩放后看到的值），同 app-text
    private static let marqueeSpeed: CGFloat = 30
    private static let marqueeGap: CGFloat = 24
    // 行首图标比字号大的量，与按钮、分段器的行内图标一致
    private static let iconEmBonus: CGFloat = 3
    // 内置图标字库被运行时登记后用的字体名
    private static let iconFontName = "LihuaUIIconsR3-Regular"
    // 内置图标字库；取到之前每次都再找：字体可能稍后才就绪
    private static var iconFont: CGFont?
    // 字库没就绪时补找的次数与间隔
    private static let iconFontRetries = 3
    private static let iconFontRetryDelay: TimeInterval = 0.5
    // 字形图片，键 = 字形 / 字号 / 颜色
    private static var iconImages: [String: UIImage] = [:]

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
    // 交给系统的行高与选中条圆角：都已按缩放比例放大
    private var rowHeight: CGFloat = 44
    private var capsuleRadius: CGFloat = 0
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
    // 系统选中条：挂在滚轮下的一个普通视图
    private weak var bar: UIView?
    // 选中条系统默认的圆角，改回胶囊时用
    private var barRadius: CGFloat = 0
    // 是否动过选中条的圆角
    private var barStyled = false
    // 找不到选中条时是否已补找过一次
    private var barRetried = false
    // 跑马灯：盖在选中条上的一层，和滚轮同中心、同缩放；显示期间系统标题里对应的那一行清空
    private let marquee = LihuaMarquee()
    private var marqueeHeight: NSLayoutConstraint?
    private var blanked = -1
    // 字库没就绪时等着补找的任务，以及已经补找的次数
    private var iconRefresh: DispatchWorkItem?
    private var iconRefreshTries = 0
    private var touching = false
    private var restWork: DispatchWorkItem?
    private let touchObserver = TouchObserver()
    private let onChange: (NSNumber, NSNumber) -> Void

    /**
     * 挂滚轮（替换已有）：labels 为各列文案首尾相接，icons 为各行行首图标在内置图标字库中的字形（空串表示没有图标），
     * counts 为各列行数，disabled 为禁用行在 labels 中的下标，selected 为各列当前行下标；
     * capsuleRadius 是选中条圆角，0 表示沿用系统默认胶囊
     */
    public static func attachSwift(id: String, host: UIView, labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, selected: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String, capsuleRadius: NSNumber, onChange: @escaping (NSNumber, NSNumber) -> Void) {
        let work = { () -> Void in
            LihuaWheel.wheels[id]?.detach()
            let wheel = LihuaWheel(onChange: onChange)
            LihuaWheel.wheels[id] = wheel
            wheel.apply(labels: labels, icons: icons, counts: counts, disabled: disabled, rowHeight: rowHeight, fontSize: fontSize, colorText: colorText, colorDisabled: colorDisabled)
            wheel.setCapsule(radius: capsuleRadius)
            wheel.selected = LihuaWheel.clamp(selected, counts: wheel.counts)
            host.addSubview(wheel.picker)
            host.addSubview(wheel.marquee)
            wheel.observeTouches()
            wheel.fit(host: host)
            wheel.pinMarquee()
            wheel.showSelection(animated: false)
            wheel.styleBar()
            wheel.scheduleRest(after: 0.1)
        }
        LihuaWheel.onMain(work)
    }

    /**
     * 整体更新行、行高、字号、文字颜色与选中条圆角，并停回 selected 指定的行（无动画）
     */
    public static func updateSwift(id: String, labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, selected: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String, capsuleRadius: NSNumber) {
        let work = { () -> Void in
            guard let wheel = LihuaWheel.wheels[id] else {
                return
            }
            wheel.apply(labels: labels, icons: icons, counts: counts, disabled: disabled, rowHeight: rowHeight, fontSize: fontSize, colorText: colorText, colorDisabled: colorDisabled)
            wheel.setCapsule(radius: capsuleRadius)
            wheel.selected = LihuaWheel.clamp(selected, counts: wheel.counts)
            if let host = wheel.picker.superview {
                wheel.fit(host: host)
            }
            wheel.iconRefreshTries = 0
            wheel.dismissMarquee()
            wheel.picker.reloadAllComponents()
            wheel.showSelection(animated: false)
            wheel.styleBar()
            wheel.scheduleRest(after: 0.1)
        }
        LihuaWheel.onMain(work)
    }

    /**
     * 让某一列滚到指定行
     */
    public static func selectSwift(id: String, column: NSNumber, index: NSNumber, animated: Bool) {
        let work = { () -> Void in
            guard let wheel = LihuaWheel.wheels[id], column.intValue >= 0, column.intValue < wheel.counts.count else {
                return
            }
            wheel.move(column: column.intValue, to: index.intValue)
            wheel.dismissMarquee()
            wheel.picker.selectRow(wheel.selected[column.intValue], inComponent: column.intValue, animated: animated)
            // 系统的滚动动画时长固定，等它走完再看选中行要不要滚起来
            wheel.scheduleRest(after: animated ? 0.45 : 0)
        }
        LihuaWheel.onMain(work)
    }

    /**
     * 摘掉元素上的滚轮
     */
    public static func detachSwift(id: String) {
        let work = { () -> Void in
            LihuaWheel.wheels[id]?.detach()
            LihuaWheel.wheels.removeValue(forKey: id)
        }
        LihuaWheel.onMain(work)
    }

    private init(onChange: @escaping (NSNumber, NSNumber) -> Void) {
        self.onChange = onChange
        super.init()
        picker.dataSource = self
        picker.delegate = self
        picker.backgroundColor = UIColor.clear
    }

    private func detach() {
        dismissMarquee()
        touching = false
        iconRefresh?.cancel()
        iconRefresh = nil
        if let view = touchObserver.view {
            view.removeGestureRecognizer(touchObserver)
        }
        marquee.removeFromSuperview()
        picker.removeFromSuperview()
    }

    /**
     * 观察落在滚轮上的手指。系统滚轮在手指按着时不报行变化，所以盖层只能一按下就收起、把标题还给这一行，
     * 它才能跟着行一起滚走；抬起后等停稳再看要不要重新起滚。
     * 观察器从不识别成功，也不拦滚轮自己的手势
     */
    private func observeTouches() {
        touchObserver.onDown = { [weak self] in
            guard let wheel = self else {
                return
            }
            wheel.touching = true
            wheel.dismissMarquee()
        }
        touchObserver.onUp = { [weak self] in
            guard let wheel = self else {
                return
            }
            wheel.touching = false
            wheel.scheduleRest(after: 0.35)
        }
        picker.addGestureRecognizer(touchObserver)
    }

    /** 等滚轮停稳：停稳前又动了的话，后一次调用会顶掉前一次。 */
    private func scheduleRest(after delay: TimeInterval) {
        restWork?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.rest()
        }
        restWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    /**
     * 字库还没就绪时稍后重取一遍各行标题：运行时登记字体是异步的，刚挂上就取字形可能取不到。
     * 补找几次仍没有就作罢，等下次整体更新
     */
    private func scheduleIconRefresh() {
        guard iconRefresh == nil, iconRefreshTries < LihuaWheel.iconFontRetries else {
            return
        }
        iconRefreshTries += 1
        let work = DispatchWorkItem { [weak self] in
            guard let wheel = self else {
                return
            }
            wheel.iconRefresh = nil
            if LihuaWheel.loadIconFont() != nil {
                wheel.picker.reloadAllComponents()
            } else {
                wheel.scheduleIconRefresh()
            }
        }
        iconRefresh = work
        DispatchQueue.main.asyncAfter(deadline: .now() + LihuaWheel.iconFontRetryDelay, execute: work)
    }

    /**
     * 停稳：单列且选中行文字放不下时，盖上一层跑马灯，并把系统里这一行的标题清空。
     * 盖层的文字、字号、位置都照系统选中条里那份来，换过去时看不出接缝
     */
    private func rest() {
        restWork = nil
        guard !touching, counts.count == 1, counts[0] > 0 else {
            return
        }
        let row = selected[0]
        // 这一行的跑马灯已经在滚：接着滚，不从头来
        guard row >= 0, row < counts[0], marquee.isHidden else {
            return
        }
        // 抬手后系统先吸附或滑行一段才报新行：滚轮不在记录的这一行上就是还在动，等它报过来再起滚，
        // 免得把旧行的文案盖到已经换了的选中条上
        guard picker.selectedRow(inComponent: 0) == row else {
            return
        }
        // 盖层的高照系统选中条里那份标题来；宿主尺寸可能刚变，先把没做的布局做完，盖层的宽才是现在的
        marqueeHeight?.constant = LihuaWheel.lensRowHeight(rowHeight, displayScale: picker.traitCollection.displayScale)
        picker.superview?.layoutIfNeeded()
        let text = lensTitle(at: row)
        guard ceil(text.size().width) > marquee.bounds.width + 0.5 else {
            return
        }
        marquee.play(text, font: UIFont.systemFont(ofSize: LihuaWheel.lensFontSize), speed: LihuaWheel.marqueeSpeed / scale, gap: LihuaWheel.marqueeGap / scale)
        marquee.isHidden = false
        blanked = row
        picker.reloadComponent(0)
    }

    /** 收起跑马灯并把系统标题还原；触摸、滚动、整体更新之前都要先收起。 */
    private func dismissMarquee() {
        restWork?.cancel()
        restWork = nil
        guard !marquee.isHidden || blanked >= 0 else {
            return
        }
        marquee.stop()
        marquee.isHidden = true
        blanked = -1
        if counts.count == 1 {
            picker.reloadComponent(0)
        }
    }

    private func apply(labels: [String], icons: [String], counts: Array<NSNumber>, disabled: Array<NSNumber>, rowHeight: NSNumber, fontSize: NSNumber, colorText: String, colorDisabled: String) {
        self.labels = labels
        self.icons = icons
        self.counts = counts.map { max(0, $0.intValue) }
        self.disabled = Set(disabled.map { $0.intValue })
        let requested = fontSize.doubleValue
        let size = requested.isFinite && requested > 0 ? CGFloat(requested) : LihuaWheel.systemFontSize
        // 比例限在合理范围：宿主很小或字号传错时不至于把滚轮放到离谱
        scale = min(3, max(0.25, size / LihuaWheel.systemFontSize))
        // 图标视觉上比字号大一点；与行高一样，交给系统前先按比例放大
        iconEm = (size + LihuaWheel.iconEmBonus) / scale
        let height = rowHeight.doubleValue
        self.rowHeight = (height.isFinite && height > 0 ? CGFloat(height) : 44) / scale
        self.colorText = LihuaWheel.color(colorText, fallback: UIColor.label)
        self.colorDisabled = LihuaWheel.color(colorDisabled, fallback: UIColor.tertiaryLabel)
    }

    /** 记下要用的选中条圆角（已按缩放比例放大），非正数与非法值都按系统默认胶囊处理。 */
    private func setCapsule(radius: NSNumber) {
        let value = radius.doubleValue
        capsuleRadius = value.isFinite && value > 0 ? CGFloat(value) / scale : 0
    }

    /**
     * 按缩放比例铺满宿主：滚轮本身放大到宿主的若干倍，再整体缩小回去，铺满后视觉尺寸正好等于宿主
     */
    private func fit(host: UIView) {
        guard fittedScale != scale || widthConstraint == nil else {
            return
        }
        picker.transform = CGAffineTransform(scaleX: scale, y: scale)
        // 盖层的文字按系统的字号画，跟着滚轮一起缩放
        marquee.transform = CGAffineTransform(scaleX: scale, y: scale)
        NSLayoutConstraint.deactivate([widthConstraint, heightConstraint].compactMap { $0 })
        picker.translatesAutoresizingMaskIntoConstraints = false
        let width = picker.widthAnchor.constraint(equalTo: host.widthAnchor, multiplier: 1 / scale)
        let height = picker.heightAnchor.constraint(equalTo: host.heightAnchor, multiplier: 1 / scale)
        NSLayoutConstraint.activate([
            picker.centerXAnchor.constraint(equalTo: host.centerXAnchor),
            picker.centerYAnchor.constraint(equalTo: host.centerYAnchor),
            width,
            height
        ])
        widthConstraint = width
        heightConstraint = height
        fittedScale = scale
    }

    /**
     * 把跑马灯层钉在滚轮的选中条上：同中心，宽度同选中条里那份标题，高度起滚前再按行高重设。
     * 宿主尺寸变了（比如转屏）两者一起变，不用等下一次起滚才对上位
     */
    private func pinMarquee() {
        marquee.translatesAutoresizingMaskIntoConstraints = false
        let height = marquee.heightAnchor.constraint(equalToConstant: rowHeight)
        marqueeHeight = height
        NSLayoutConstraint.activate([
            marquee.centerXAnchor.constraint(equalTo: picker.centerXAnchor),
            marquee.centerYAnchor.constraint(equalTo: picker.centerYAnchor),
            marquee.widthAnchor.constraint(equalTo: picker.widthAnchor, constant: -LihuaWheel.titleInset * 2),
            height
        ])
    }

    /**
     * 系统给选中条里那份标题用的高度：行高按屏幕像素向下取整。
     * 盖层用同一个值，两边文字的竖直位置才逐像素对得上
     */
    private static func lensRowHeight(_ rowHeight: CGFloat, displayScale: CGFloat) -> CGFloat {
        guard displayScale > 0 else {
            return rowHeight
        }
        return floor(rowHeight * displayScale) / displayScale
    }

    /**
     * 把系统选中条改成指定圆角。选中条入层级后才有，改完系统不会改回去；
     * 找不到时保持系统默认
     */
    private func styleBar() {
        if bar == nil {
            bar = LihuaWheel.selectionBar(in: picker)
            barRadius = bar?.layer.cornerRadius ?? 0
        }
        guard let bar = bar else {
            // 沿用系统胶囊时不必找；其余情况下一轮补找一次
            if capsuleRadius > 0 && !barRetried {
                barRetried = true
                DispatchQueue.main.async { [weak self] in
                    self?.styleBar()
                }
            }
            return
        }
        // 没改过又沿用系统默认，就不碰它
        if capsuleRadius <= 0 && !barStyled {
            return
        }
        // 系统默认圆角为 0 时胶囊另有画法，用不小于半高的值保证仍是胶囊
        bar.layer.cornerRadius = capsuleRadius > 0 ? capsuleRadius : max(barRadius, rowHeight)
        barStyled = true
    }

    private static func selectionBar(in picker: UIPickerView) -> UIView? {
        return picker.subviews.first {
            String(describing: type(of: $0)) == "UIView" && $0.backgroundColor != nil
        }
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
        let key = "\(char)/\(size)/\(red)/\(green)/\(blue)/\(alpha)"
        if let image = iconImages[key] {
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
        iconImages[key] = image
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
     * 行文字交给系统标题绘制：只给文案与颜色，字号由系统定（再随整轮缩放）；
     * 跑马灯显示期间，被盖住的那一行交白卷
     */
    public func pickerView(_ pickerView: UIPickerView, attributedTitleForRow row: Int, forComponent component: Int) -> NSAttributedString? {
        guard component < counts.count, row >= 0, row < counts[component] else {
            return nil
        }
        let flat = offset(of: component) + row
        if flat == blanked {
            return NSAttributedString(string: "")
        }
        return title(at: flat)
    }

    /** 跑马灯用的那份标题：文字换成系统在选中条里用的字号（图标原样，系统也不放大它）。 */
    private func lensTitle(at flat: Int) -> NSAttributedString {
        let text = NSMutableAttributedString(attributedString: title(at: flat))
        text.addAttribute(.font, value: UIFont.systemFont(ofSize: LihuaWheel.lensFontSize), range: NSRange(location: 0, length: text.length))
        return text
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
        guard LihuaWheel.loadIconFont() != nil else {
            // 这一行该有图标、字库却还没就绪：稍后重取一遍各行标题，把图标补上
            scheduleIconRefresh()
            return text
        }
        guard let image = LihuaWheel.glyphImage(UniChar(scalar.value), size: iconEm, color: color, scale: picker.traitCollection.displayScale) else {
            return text
        }
        let attachment = NSTextAttachment()
        attachment.image = image
        attachment.bounds = CGRect(
            x: 0,
            y: (UIFont.systemFont(ofSize: LihuaWheel.systemFontSize).capHeight - image.size.height) / 2,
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
        // 没换行（比如拖了一下又拨回原行）：正在滚的文案不用动
        guard selected[component] != row else {
            return
        }
        // 换了行：先收起跑马灯，稍等一下再按新的选中行起滚
        dismissMarquee()
        scheduleRest(after: 0.25)
        move(column: component, to: row)
        onChange(NSNumber(value: component), NSNumber(value: row))
    }
}

/**
 * 跑马灯层：一个裁剪的窗口，里面是首尾相接的两份文案，出现后先停一会儿再沿横向循环平移。
 * 停着的这一会儿和系统标题一个样（截断后居中），起滚那一帧才换成完整的文案。
 * 坐标是整轮缩放前的点，层本身跟着滚轮一起缩放
 */
private final class LihuaMarquee: UIView {
    // 出现后先停这么久再起滚，单位为秒；同 app-text
    private static let startDelay: TimeInterval = 0.35
    private static let scrollKey = "scroll"
    private static let swapKey = "swap"

    private let track = UIView()
    // 起滚位置上的那份文案、跟在它后面的另一份、起滚前照系统样子显示的那份
    private let head = UILabel()
    private let follower = UILabel()
    private let still = UILabel()
    // 正在播放的参数，以及播放时这层的尺寸
    private var playing: (text: NSAttributedString, font: UIFont, speed: CGFloat, gap: CGFloat)?
    private var laidOut: CGSize = .zero

    override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
        isHidden = true
        // 不接触摸，手指照样落到下面的滚轮上
        isUserInteractionEnabled = false
        addSubview(track)
        for label in [head, follower, still] {
            label.numberOfLines = 1
            track.addSubview(label)
        }
        head.lineBreakMode = .byClipping
        follower.lineBreakMode = .byClipping
        // 系统标题的配置：居中、放不下时截掉尾部
        still.textAlignment = .center
        still.lineBreakMode = .byTruncatingTail
    }

    convenience init() {
        self.init(frame: .zero)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    /**
     * 换上要滚的文案并开始播放。系统标题放不下时是先截断再居中，起滚的位置照这个来；
     * 起滚前这层和系统标题一个样，换过去看不出接缝
     */
    func play(_ text: NSAttributedString, font: UIFont, speed: CGFloat, gap: CGFloat) {
        stop()
        for label in [head, follower, still] {
            label.font = font
            label.attributedText = text
        }
        let width = ceil(text.size().width)
        // 起点取标签给的文本框左边：它已经按屏幕像素对齐过，直接算居中会差出不到一个像素
        let left = max(0, still.textRect(forBounds: CGRect(origin: .zero, size: bounds.size), limitedToNumberOfLines: 1).minX)
        still.frame = bounds
        head.frame = CGRect(x: left, y: 0, width: width, height: bounds.height)
        follower.frame = CGRect(x: left + width + gap, y: 0, width: width, height: bounds.height)
        track.frame = bounds
        let begin = track.layer.convertTime(CACurrentMediaTime(), from: nil) + LihuaMarquee.startDelay
        let scroll = CABasicAnimation(keyPath: "transform.translation.x")
        scroll.fromValue = 0
        scroll.toValue = -(width + gap)
        scroll.duration = Double(width + gap) / Double(speed)
        scroll.repeatCount = .infinity
        scroll.beginTime = begin
        scroll.fillMode = .backwards
        scroll.isRemovedOnCompletion = false
        track.layer.add(scroll, forKey: LihuaMarquee.scrollKey)
        // 起滚那一帧换成完整的文案：两段透明度动画和滚动挂在同一条时间线上，不靠定时器
        head.layer.opacity = 1
        still.layer.opacity = 0
        head.layer.add(LihuaMarquee.swap(from: 0, to: 1, at: begin), forKey: LihuaMarquee.swapKey)
        still.layer.add(LihuaMarquee.swap(from: 1, to: 0, at: begin), forKey: LihuaMarquee.swapKey)
        playing = (text, font, speed, gap)
        laidOut = bounds.size
    }

    /** 回到起滚位置。 */
    func stop() {
        track.layer.removeAnimation(forKey: LihuaMarquee.scrollKey)
        head.layer.removeAnimation(forKey: LihuaMarquee.swapKey)
        still.layer.removeAnimation(forKey: LihuaMarquee.swapKey)
        playing = nil
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        // 显示中这层的尺寸变了（比如转屏）：按新的宽度从头滚
        guard !isHidden, laidOut != bounds.size, let current = playing else {
            return
        }
        play(current.text, font: current.font, speed: current.speed, gap: current.gap)
    }

    /** 到点前显示 from、到点后换成 to 的透明度动画；到点后的样子由图层自己记着。 */
    private static func swap(from: Float, to: Float, at time: CFTimeInterval) -> CABasicAnimation {
        let swap = CABasicAnimation(keyPath: "opacity")
        swap.fromValue = from
        swap.toValue = to
        swap.duration = 0
        swap.beginTime = time
        swap.fillMode = .backwards
        return swap
    }
}

/**
 * 只观察、不识别的手势识别器：手指按下、全部抬起时各回调一次。
 * 它从不进入识别成功的状态；滚轮的拖动手势识别成功时默认会把别的识别器判失败，
 * 所以两边都放开：不拦滚轮的手势，也不被它拦下，抬起才有回调
 */
private final class TouchObserver: UIGestureRecognizer, UIGestureRecognizerDelegate {
    var onDown: (() -> Void)?
    var onUp: (() -> Void)?

    override init(target: Any?, action: Selector?) {
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
        delegate = self
    }

    convenience init() {
        self.init(target: nil, action: nil)
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
        return false
    }

    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
        return false
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        return true
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesBegan(touches, with: event)
        onDown?()
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesEnded(touches, with: event)
        finish(event)
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesCancelled(touches, with: event)
        finish(event)
    }

    private func finish(_ event: UIEvent) {
        let held = event.allTouches?.filter { $0.phase != .ended && $0.phase != .cancelled }
        if held?.isEmpty ?? true {
            state = .failed
            onUp?()
        }
    }
}
