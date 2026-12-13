import UIKit
import unimoduleMioNativeIcon

public final class MioSegmented: NSObject {
    private static var instances: [String: MioSegmented] = [:]
    private let control = UISegmentedControl(items: [])
    private let select: (String) -> Void
    private let measure: (NSNumber, NSNumber) -> Void
    private let unavailable: (String) -> Void
    private var values: [String] = []
    private var icons: [String] = []
    private var labels: [String] = []
    private var lastSize: CGSize?

    private init(select: @escaping (String) -> Void, measure: @escaping (NSNumber, NSNumber) -> Void,
                 unavailable: @escaping (String) -> Void) {
        self.select = select
        self.measure = measure
        self.unavailable = unavailable
        super.init()
        control.addTarget(self, action: #selector(changed), for: .valueChanged)
    }

    /// 按本次交互所在的选项表回传业务值。
    @objc private func changed() {
        let index = control.selectedSegmentIndex
        guard values.indices.contains(index), control.isEnabled, control.isEnabledForSegment(at: index) else { return }
        select(values[index])
    }

    /// 系统控件铺满宿主宽度，高度由 UIKit 决定。
    public static func attach(id: String, host: UIView, select: @escaping (String) -> Void,
                              measure: @escaping (NSNumber, NSNumber) -> Void,
                              unavailable: @escaping (String) -> Void) {
        onMain {
            instances[id]?.control.removeFromSuperview()
            let item = MioSegmented(select: select, measure: measure, unavailable: unavailable)
            instances[id] = item
            let view = item.control
            host.addSubview(view)
            view.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                view.leadingAnchor.constraint(equalTo: host.leadingAnchor),
                view.trailingAnchor.constraint(equalTo: host.trailingAnchor),
                view.centerYAnchor.constraint(equalTo: host.centerYAnchor)
            ])
        }
    }

    /// 系统只接受图或文字。先备齐变化的图片，再整体提交，缺字时保留原画面等待回退。
    private func updateContent(_ labels: [String], _ icons: [String]) -> Bool {
        guard self.labels != labels || self.icons != icons else { return true }
        var images: [Int: UIImage] = [:]
        for (index, icon) in icons.enumerated() where !icon.isEmpty {
            if self.icons.indices.contains(index), self.icons[index] == icon, self.labels[index] == labels[index] { continue }
            let scale = max(1, control.traitCollection.displayScale)
            guard let image = MioNativeIcon.image(icon, size: 18, scale: scale)?.withRenderingMode(.alwaysTemplate) else {
                unavailable(icon)
                return false
            }
            image.accessibilityLabel = labels[index]
            images[index] = image
        }
        while control.numberOfSegments > labels.count {
            control.removeSegment(at: control.numberOfSegments - 1, animated: false)
        }
        for (index, label) in labels.enumerated() {
            if let image = images[index] {
                if index == control.numberOfSegments {
                    control.insertSegment(with: image, at: index, animated: false)
                } else {
                    control.setImage(image, forSegmentAt: index)
                }
            } else if icons[index].isEmpty {
                if index == control.numberOfSegments {
                    control.insertSegment(withTitle: label, at: index, animated: false)
                } else if control.titleForSegment(at: index) != label {
                    control.setTitle(label, forSegmentAt: index)
                }
            }
        }
        self.icons = icons
        self.labels = labels
        return true
    }

    /// 同步选项、禁用状态和选中段，程序设置选中段不会发出 valueChanged。
    public static func update(id: String, labels: [String], icons: [String], values: [String],
                              disabledIndices: [NSNumber], selected: NSNumber, disabled: Bool) {
        onMain {
            guard let item = instances[id], labels.count == values.count, labels.count == icons.count,
                  item.updateContent(labels, icons) else { return }
            let view = item.control
            let blocked = Set(disabledIndices.map { $0.intValue })
            for index in labels.indices {
                view.setEnabled(!blocked.contains(index), forSegmentAt: index)
            }
            item.values = values
            view.isEnabled = !disabled
            let index = values.indices.contains(selected.intValue) ? selected.intValue : UISegmentedControl.noSegment
            if view.selectedSegmentIndex != index { view.selectedSegmentIndex = index }
            let size = view.intrinsicContentSize
            if item.lastSize != size {
                item.lastSize = size
                item.measure(NSNumber(value: Double(max(0, ceil(size.width)))),
                             NSNumber(value: Double(max(0, ceil(size.height)))))
            }
        }
    }

    public static func detach(id: String) {
        onMain { instances.removeValue(forKey: id)?.control.removeFromSuperview() }
    }

    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}
