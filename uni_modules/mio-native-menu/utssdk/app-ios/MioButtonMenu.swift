import UIKit
import unimoduleMioNativeIcon

/// 桥接层始终可加载，只有支持原生玻璃按钮的系统才创建控件。
public enum MioButtonMenu {
    /// 宿主与配置分开更新，连续选中时保留同一个按钮。
    public static func attach(id: String, host: UIView, action: @escaping (String, String) -> Void,
                              measure: @escaping (NSNumber) -> Void) -> Bool {
        guard #available(iOS 26.0, *) else { return false }
        onMain {
            SystemMenuButton.instances.removeValue(forKey: id)?.detach()
            let button = SystemMenuButton(frame: .zero)
            button.action = action
            button.measure = measure
            SystemMenuButton.instances[id] = button
            host.addSubview(button)
            button.frame = host.bounds
            button.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        }
        return true
    }

    /// 整份配置提交后才替换可见菜单。
    public static func update(id: String, payload: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain { SystemMenuButton.instances[id]?.apply(payload) }
    }

    /// 退出页面时关闭系统展示。
    public static func dismiss(id: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain { SystemMenuButton.instances[id]?.dismiss() }
    }

    /// 宿主销毁时一并移除回调和系统按钮。
    public static func detach(id: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain { SystemMenuButton.instances.removeValue(forKey: id)?.detach() }
    }

    /// 保持挂载、更新和卸载在主线程有序执行。
    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}

@available(iOS 26.0, *)
final class SystemMenuButton: UIButton, MioMenuActions {
    static var instances: [String: SystemMenuButton] = [:]
    var action: ((String, String) -> Void)?
    var measure: ((NSNumber) -> Void)?
    var snapshot: MioMenuSnapshot?
    var interaction: UIContextMenuInteraction? { contextMenuInteraction }
    var displayScale: CGFloat { traitCollection.displayScale }
    private var naturalWidth: CGFloat = 0
    private var needsRootUpdate = false
    private var restoreLayers: (() -> Void)?
    private var transitionID = 0
    var waiting: [String: ([UIMenuElement]) -> Void] = [:]

    /// 保留可见的业务标题，选中和收起都由菜单负责。
    func apply(_ payload: String) {
        guard let next = MioMenuSnapshot.decode(payload), let spec = next.button else { unavailable(); return }
        let previous = snapshot
        if previous?.button != spec, !configure(spec) { unavailable(); return }
        snapshot = next
        if spec.disabled { dismiss() }
        guard previous?.levels != next.levels else { return }
        // 正在展示时不重新绑定 button.menu，让系统保留当前子菜单和手势。
        if isHeld && !spec.disabled, let previous {
            needsRootUpdate = true
            refreshVisible(from: previous)
        } else {
            reloadRoot()
        }
    }

    /// 仅在非展示期替换下次打开的入口。
    private func reloadRoot() {
        needsRootUpdate = false
        menu = makeRoot()
    }

    /// 取消未完成的异步子菜单，下次打开直接展示最新的状态。
    override func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                         willEndFor configuration: UIContextMenuConfiguration,
                                         animator: UIContextMenuInteractionAnimating?) {
        if let animator { raiseReturnPath(until: animator) }
        super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
        cancelWaiting()
        if needsRootUpdate { reloadRoot() }
    }

    /// 玻璃回收动画会回到按钮所在的视图树。逐级盖过同级内容，保留滚动容器和页面的层级。
    private func raiseReturnPath(until animator: UIContextMenuInteractionAnimating) {
        restoreLayers?()
        transitionID += 1
        let id = transitionID
        var undo: [() -> Void] = []
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        var child: UIView = self
        while let parent = child.superview, !(parent is UIWindow), !(child is UIScrollView),
              !(child.next is UIViewController) {
            let layer = child.layer
            let original = layer.zPosition
            if let top = parent.subviews.lazy.filter({ $0 !== child }).map({ $0.layer.zPosition }).max(),
               top >= original {
                let raised = top + 1
                layer.zPosition = raised
                undo.append { [weak layer] in
                    if layer?.zPosition == raised { layer?.zPosition = original }
                }
            }
            child = parent
        }
        CATransaction.commit()
        restoreLayers = {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            undo.forEach { $0() }
            CATransaction.commit()
        }
        animator.addCompletion { [weak self] in
            guard let self, self.transitionID == id else { return }
            self.restoreLayers?()
            self.restoreLayers = nil
        }
    }

    /// 系统按钮使用同一个原生控件处理按压、弹出与回收。
    private func configure(_ spec: MioMenuSnapshot.Button) -> Bool {
        var style: UIButton.Configuration
        switch spec.appearance {
        case "plain": style = .plain()
        case "prominent": style = .prominentGlass()
        default: style = .glass()
        }
        if let hex = UInt32(spec.tint.dropFirst(), radix: 16), spec.tint.count == 7 {
            tintColor = UIColor(red: CGFloat(hex >> 16) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                                blue: CGFloat(hex & 255) / 255, alpha: 1)
        } else {
            tintColor = .label
        }
        style.buttonSize = spec.height < 40 ? .small : spec.height > 44 ? .large : .medium
        if spec.round || spec.title.isEmpty { style.cornerStyle = .capsule }
        if !spec.icon.isEmpty {
            guard let image = MioNativeIcon.image(spec.icon, size: spec.iconSize, scale: max(1, displayScale)) else { return false }
            style.image = image.withRenderingMode(.alwaysTemplate)
            style.imagePadding = spec.title.isEmpty ? 0 : spec.gap
        }
        style.title = spec.title.isEmpty ? nil : spec.title
        style.titleLineBreakMode = .byTruncatingTail
        style.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { input in
            var attributes = input
            attributes.font = .systemFont(ofSize: spec.fontSize)
            return attributes
        }
        configuration = style
        let limit = CGSize(width: CGFloat.greatestFiniteMagnitude, height: spec.height)
        let width = spec.title.isEmpty ? spec.height : ceil(sizeThatFits(limit).width)
        if spec.loading {
            // 图文按钮仅替换图标。纯文本的加载指示器在原宽度内居中。
            if spec.icon.isEmpty { style.title = nil }
            style.image = nil
            style.showsActivityIndicator = true
            configuration = style
            // 系统指示器可能比图标宽。差额从两侧内距均分，保留标题和原来的宿主宽度。
            if style.title != nil {
                let extra = ceil(sizeThatFits(limit).width) - width
                if extra > 0 {
                    style.contentInsets.leading = max(0, style.contentInsets.leading - extra / 2)
                    style.contentInsets.trailing = max(0, style.contentInsets.trailing - extra / 2)
                    configuration = style
                }
            }
        }
        accessibilityLabel = spec.voice
        isEnabled = !spec.disabled
        showsMenuAsPrimaryAction = true
        preferredMenuElementOrder = .fixed
        if width != naturalWidth {
            naturalWidth = width
            measure?(NSNumber(value: Double(width)))
        }
        return true
    }

    /// 不能完整呈现图标或选项时，由组件切换至跨端实现。
    func unavailable() {
        isEnabled = false
        dismiss()
        action?("unavailable", "")
    }

    /// 关闭菜单并保留可再次点击的按钮。
    func dismiss() {
        cancelWaiting()
        contextMenuInteraction?.dismissMenu()
    }

    /// 先解除事件回调，避免系统的结束通知重新进入页面。
    func detach() {
        needsRootUpdate = false
        action = nil
        measure = nil
        dismiss()
        restoreLayers?()
        restoreLayers = nil
        menu = nil
        snapshot = nil
        removeFromSuperview()
    }
}
