import UIKit
import unimoduleMioNativeIcon

extension MioMenuSnapshot {
    /// 长按手势交给系统前检查整棵菜单树的字形，避免展开子菜单时才发现缺图。
    func iconsAvailable() -> Bool {
        var icons = [String]()
        for groups in levels.values {
            for group in groups {
                for item in group.items where !item.icon.isEmpty { icons.append(item.icon) }
            }
        }
        return icons.isEmpty || MioNativeIcon.canRender(icons)
    }
}

/// 宿主负责展示、收起及生命周期。每个宿主单独保存等待中的系统回调。
@available(iOS 26.0, *)
protocol MioMenuActions: AnyObject {
    var snapshot: MioMenuSnapshot? { get }
    var action: ((String, String) -> Void)? { get }
    var isEnabled: Bool { get }
    var displayScale: CGFloat { get }
    var interaction: UIContextMenuInteraction? { get }
    var waiting: [String: ([UIMenuElement]) -> Void] { get set }
    func unavailable()
    func dismiss()
}

@available(iOS 26.0, *)
extension MioMenuActions {
    /// 只临时调整绘制顺序，不移动宿主节点。滚动容器和页面保持原层级。
    func raiseMenuLayers(from source: UIView) -> () -> Void {
        var undo: [() -> Void] = []
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        var child = source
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
        return {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            undo.forEach { $0() }
            CATransaction.commit()
        }
    }

    /// 按钮和长按预览均从根菜单开始，未加载的根列表也可显示系统进度。
    func makeRoot() -> UIMenu? {
        let root = MioMenuSnapshot.root
        guard let groups = snapshot?.levels[root] else { return nil }
        let children = groups.isEmpty ? [deferred(root, notify: false)] : elements(groups)
        return UIMenu(identifier: UIMenu.Identifier(root), children: children)
    }

    /// 分组由系统画分隔线，横排用系统的紧凑或带标题布局。
    private func elements(_ groups: [MioMenuSnapshot.Group]) -> [UIMenuElement] {
        var children = [UIMenuElement]()
        for group in groups {
            let rows = group.items.map(element)
            if groups.count == 1 && group.size == "large" { return rows }
            let section = UIMenu(options: .displayInline, children: rows)
            if group.size == "small" { section.preferredElementSize = .small }
            if group.size == "medium" { section.preferredElementSize = .medium }
            children.append(section)
        }
        return children
    }

    /// 只有叶子提交选择。禁用分支显示为不可点的行，防止绕过父级进入子菜单。
    private func element(_ item: MioMenuSnapshot.Item) -> UIMenuElement {
        let id = item.id
        let image = MioNativeIcon.image(item.icon, size: 18, scale: max(1, displayScale))?.withRenderingMode(.alwaysTemplate)
        if !item.icon.isEmpty && image == nil {
            // 等系统完成当前菜单构造后再切换组件，避免在更新回调内拆掉宿主。
            DispatchQueue.main.async { [weak self] in self?.unavailable() }
        }
        if item.branch && !item.disabled {
            return UIMenu(title: item.label, image: image, identifier: UIMenu.Identifier(id),
                          options: item.danger ? .destructive : [], children: [deferred(id, notify: true)])
        }
        var attributes = UIMenuElement.Attributes()
        if item.disabled { attributes.insert(.disabled) }
        if item.danger { attributes.insert(.destructive) }
        if item.keep { attributes.insert(.keepsMenuPresented) }
        return UIAction(title: item.label, image: image, identifier: UIAction.Identifier(id),
                        attributes: attributes, state: item.checked ? .on : .off) { [weak self] _ in
            guard let self, self.isEnabled else { return }
            self.action?("select", id)
        }
    }

    /// 进入分支时读取最新的内容。占位层由系统转圈，数据到达后再完成本次请求。
    private func deferred(_ path: String, notify: Bool) -> UIDeferredMenuElement {
        UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self, self.isEnabled, let groups = self.snapshot?.levels[path] else {
                complete([])
                return
            }
            if groups.isEmpty {
                self.waiting.updateValue(complete, forKey: path)?([])
            } else {
                complete(self.elements(groups))
            }
            if notify { self.action?("expand", path) }
        }
    }

    /// 结束时先解除引用，再完成系统回调，避免关闭与卸载重复完成同一个请求。
    func cancelWaiting() {
        let previous = waiting
        waiting.removeAll()
        for complete in previous.values { complete([]) }
    }

    /// 每个可见层分别更新，异步加载完成只交付给原请求，避免同一次更新展开两遍。
    func refreshVisible(from previous: MioMenuSnapshot) {
        guard let levels = snapshot?.levels else { return }
        let pending = Set(waiting.keys)
        for path in pending where levels[path]?.isEmpty != true {
            guard let complete = waiting.removeValue(forKey: path) else { continue }
            complete(levels[path].map(elements) ?? [])
        }
        var removed = false
        interaction?.updateVisibleMenu { current in
            let path = current.identifier.rawValue
            guard previous.levels[path] != nil else { return current }
            guard let groups = levels[path] else {
                removed = true
                return current
            }
            if pending.contains(path) || groups == previous.levels[path] { return current }
            let rows = groups.isEmpty ? [self.deferred(path, notify: false)] : self.elements(groups)
            return current.replacingChildren(rows)
        }
        if removed { dismiss() }
    }
}
