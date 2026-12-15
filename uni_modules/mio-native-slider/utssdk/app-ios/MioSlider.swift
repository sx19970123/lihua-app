import UIKit
import DCloudUniappRuntime

public final class MioSlider: NSObject {
    private static var instances: [String: MioSlider] = [:]
    private let control = UISlider()
    private let steps: Int
    private let input: (String, NSNumber) -> Void
    private var index = -1
    private var touching = false
    private var dragging = false

    private init(steps: Int, stops: Bool, input: @escaping (String, NSNumber) -> Void) {
        self.steps = steps
        self.input = input
        super.init()
        // 系统刻度的位置使用 0...1。步长从业务数轴换算，避免大起点和小数在 Float 中丢失精度。
        control.semanticContentAttribute = .forceLeftToRight
        if #available(iOS 26.0, *), stops {
            control.trackConfiguration = .init(allowsTickValuesOnly: true, numberOfTicks: steps + 1)
        }
        control.isContinuous = true
        control.addTarget(self, action: #selector(began), for: .touchDown)
        control.addTarget(self, action: #selector(moved), for: [.touchDragInside, .touchDragOutside])
        control.addTarget(self, action: #selector(changed), for: .valueChanged)
        control.addTarget(self, action: #selector(ended), for: [.touchUpInside, .touchUpOutside])
        control.addTarget(self, action: #selector(cancelled), for: .touchCancel)
    }

    private var current: Int {
        Int((Double(control.value) * Double(steps)).rounded())
    }

    @objc private func began() {
        touching = true
    }

    @objc private func moved() {
        guard touching, !dragging else { return }
        dragging = true
        input("start", NSNumber(value: index))
    }

    @objc private func changed() {
        guard control.isEnabled, control.isUserInteractionEnabled, current != index else { return }
        if touching { moved() }
        index = current
        input(dragging ? "input" : "select", NSNumber(value: index))
    }

    @objc private func ended() {
        guard touching else { return }
        touching = false
        let wasDragging = dragging
        dragging = false
        let previous = index
        index = current
        control.setValue(Float(index) / Float(steps), animated: false)
        if wasDragging || previous != index {
            input(wasDragging ? "end" : "select", NSNumber(value: index))
        }
    }

    @objc private func cancelled() {
        touching = false
        if dragging {
            dragging = false
            input("cancel", NSNumber(value: index))
        }
    }

    public static func attach(id: String, host: UIView, steps: NSNumber, stops: Bool,
                              input: @escaping (String, NSNumber) -> Void) {
        onMain {
            instances[id]?.control.removeFromSuperview()
            let item = MioSlider(steps: steps.intValue, stops: stops, input: input)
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

    /// 父级回传相同档位时不写 value，避免在跟手阶段打断 UIKit 的原生动效。
    private func apply(_ next: Int, disabled: Bool, locked: Bool, tint: String, trackTint: String, thumbTint: String) {
        if disabled || locked || next != index {
            touching = false
            dragging = false
            if control.isTracking { control.cancelTracking(with: nil) }
        }
        control.isEnabled = !disabled
        control.isUserInteractionEnabled = !disabled && !locked
        if next != index {
            index = next
            control.setValue(Float(index) / Float(steps), animated: false)
        }
        let fill = tint.isEmpty ? nil : UTSiOS.colorWithString(tint)
        let track = trackTint.isEmpty ? nil : UTSiOS.colorWithString(trackTint)
        let thumb = thumbTint.isEmpty ? nil : UTSiOS.colorWithString(thumbTint)
        if control.minimumTrackTintColor != fill { control.minimumTrackTintColor = fill }
        if control.maximumTrackTintColor != track { control.maximumTrackTintColor = track }
        if control.thumbTintColor != thumb { control.thumbTintColor = thumb }
    }

    public static func update(id: String, index: NSNumber, disabled: Bool, locked: Bool,
                              tint: String, trackTint: String, thumbTint: String) {
        onMain {
            instances[id]?.apply(index.intValue, disabled: disabled, locked: locked,
                                 tint: tint, trackTint: trackTint, thumbTint: thumbTint)
        }
    }

    public static func detach(id: String) {
        onMain { instances.removeValue(forKey: id)?.control.removeFromSuperview() }
    }

    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}
