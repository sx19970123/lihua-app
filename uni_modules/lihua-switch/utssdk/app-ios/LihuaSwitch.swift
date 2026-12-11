import UIKit
import DCloudUniappRuntime

public final class LihuaSwitch: NSObject {
    private static var controls: [String: LihuaSwitch] = [:]
    private let control = UISwitch()
    private let change: (Bool) -> Void

    private init(change: @escaping (Bool) -> Void) {
        self.change = change
        super.init()
        control.addTarget(self, action: #selector(valueChanged), for: .valueChanged)
    }

    @objc private func valueChanged() {
        change(control.isOn)
    }

    /// 保持系统固有尺寸，控件接管整次触摸。
    public static func attach(id: String, host: UIView, checked: Bool, disabled: Bool, locked: Bool,
                              tint: String, thumbTint: String, change: @escaping (Bool) -> Void) {
        onMain {
            controls[id]?.control.removeFromSuperview()
            let item = LihuaSwitch(change: change)
            controls[id] = item
            let view = item.control
            host.addSubview(view)
            view.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                view.centerXAnchor.constraint(equalTo: host.centerXAnchor),
                view.centerYAnchor.constraint(equalTo: host.centerYAnchor)
            ])
            item.apply(checked, disabled, locked, tint, thumbTint, animated: false)
        }
    }

    public static func update(id: String, checked: Bool, disabled: Bool, locked: Bool, tint: String, thumbTint: String) {
        onMain { controls[id]?.apply(checked, disabled, locked, tint, thumbTint, animated: true) }
    }

    private func apply(_ checked: Bool, _ disabled: Bool, _ locked: Bool, _ tint: String, _ thumbTint: String, animated: Bool) {
        control.isEnabled = !disabled
        control.isUserInteractionEnabled = !disabled && !locked
        if control.isOn != checked { control.setOn(checked, animated: animated) }
        let trackColor = tint.isEmpty ? nil : UTSiOS.colorWithString(tint)
        let thumbColor = thumbTint.isEmpty ? nil : UTSiOS.colorWithString(thumbTint)
        if control.onTintColor != trackColor { control.onTintColor = trackColor }
        if control.thumbTintColor != thumbColor { control.thumbTintColor = thumbColor }
    }

    public static func detach(id: String) {
        onMain { controls.removeValue(forKey: id)?.control.removeFromSuperview() }
    }

    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}
