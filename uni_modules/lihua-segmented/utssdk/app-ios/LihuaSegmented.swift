import UIKit

public final class LihuaSegmented: NSObject {
    private static var instances: [String: LihuaSegmented] = [:]
    private let control = UISegmentedControl(items: [])
    private let select: (String) -> Void
    private let measure: (NSNumber, NSNumber) -> Void
    private var values: [String] = []
    private var lastSize: CGSize?

    private init(select: @escaping (String) -> Void, measure: @escaping (NSNumber, NSNumber) -> Void) {
        self.select = select
        self.measure = measure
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
                              measure: @escaping (NSNumber, NSNumber) -> Void) {
        onMain {
            instances[id]?.control.removeFromSuperview()
            let item = LihuaSegmented(select: select, measure: measure)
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

    /// 同步选项、禁用状态和选中段，程序设置选中段不会发出 valueChanged。
    public static func update(id: String, labels: [String], values: [String], disabledIndices: [NSNumber],
                              selected: NSNumber, disabled: Bool) {
        onMain {
            guard let item = instances[id], labels.count == values.count else { return }
            let view = item.control
            while view.numberOfSegments > labels.count {
                view.removeSegment(at: view.numberOfSegments - 1, animated: false)
            }
            let blocked = Set(disabledIndices.map { $0.intValue })
            for (index, label) in labels.enumerated() {
                if index == view.numberOfSegments {
                    view.insertSegment(withTitle: label, at: index, animated: false)
                } else if view.titleForSegment(at: index) != label {
                    view.setTitle(label, forSegmentAt: index)
                }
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
