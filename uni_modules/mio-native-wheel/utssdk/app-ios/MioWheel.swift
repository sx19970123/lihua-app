import UIKit
import unimoduleMioNativeIcon

/**
 * 系统滚轮：UIPickerView 铺满元素的原生视图，可含多列；行文案、行首图标、行高、字号与文字颜色由调用方下发，
 * 渐隐与选中条处的折射交给系统。系统标题的字号是定值，所以字号靠整轮等比缩放实现：
 * 行高按同一比例换算后交给系统；行首图标取图标库的字形画成图片放进系统标题，随标题一起缩放
 */
public class MioWheel: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
    // 元素 id → 实例
    private static var wheels: [String: MioWheel] = [:]
    // 系统标题的字号；系统改了这个值，各档字号会跟着偏移
    private static let systemFontSize: CGFloat = 21
    // 行首图标比字号大的量，与按钮、分段器的行内图标一致
    private static let iconEmBonus: CGFloat = 3
    // 字库没就绪时补找的次数与间隔
    private static let iconFontRetries = 3
    private static let iconFontRetryDelay: TimeInterval = 0.5
    let picker = UIPickerView()
    // 各列文案首尾相接
    private var labels: [String] = []
    // 各行行首图标字形，与 labels 一一对应；空串表示没有图标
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
     * 挂滚轮（替换已有）：labels 为各列文案首尾相接，icons 为各行行首图标字形（空串表示没有图标），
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
            // 重新绘制可见行，仍未就绪的行会合并下一次重试。
            wheel.picker.reloadAllComponents()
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
        guard flat < icons.count, !icons[flat].isEmpty else { return text }
        guard let image = MioNativeIcon.image(icons[flat], size: iconEm, color: color, scale: max(1, picker.traitCollection.displayScale)) else {
            scheduleIconRefresh()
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
