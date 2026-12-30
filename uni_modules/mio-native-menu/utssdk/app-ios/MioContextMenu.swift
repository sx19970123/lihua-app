import UIKit

/// 每张卡片只绑定一次系统交互。按下后才准备这次操作的选项，松开或结束时释放。
public enum MioContextMenu {
    /// UIContextMenuInteraction 弱持有代理，随触发器的挂载与卸载管理它。
    public static func attach(id: String, host: UIView, action: @escaping (String, String, String) -> Void) -> Bool {
        guard #available(iOS 26.0, *) else { return false }
        onMain {
            PreviewHost.instances.removeValue(forKey: id)?.detach()
            let target = PreviewHost()
            target.send = action
            PreviewHost.instances[id] = target
            host.addInteraction(target.interaction)
        }
        return true
    }

    /// 同步检查可展示性，便于触发器在长按识别前选择自绘路径。
    public static func prepare(id: String, token: String, payload: String) -> Bool {
        guard #available(iOS 26.0, *), let menu = MioMenuSnapshot.decode(payload), menu.iconsAvailable() else { return false }
        return apply(id: id, token: token) { host in host.prepare(token: token, menu: menu) }
    }

    /// 数据更新只交给原来的触点，不能用迟到的请求重新打开菜单。
    public static func update(id: String, token: String, payload: String) -> Bool {
        guard #available(iOS 26.0, *), let menu = MioMenuSnapshot.decode(payload), menu.iconsAvailable() else { return false }
        return apply(id: id, token: token) { host in
            guard let press = host.current, press.token == token else { return false }
            press.update(menu)
            return true
        }
    }

    /// 系统可能在开始展示前就取消原卡片的触摸。已交接的请求仍由 UIKit 收尾。
    public static func endPress(id: String, token: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain {
            guard let host = PreviewHost.instances[id], let press = host.current,
                  press.token == token, press.state == .ready else { return }
            host.finish(press)
        }
    }

    /// 手动关闭支持准备和已展示两种状态。
    public static func dismiss(id: String, token: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain {
            guard let press = PreviewHost.instances[id]?.current, press.token == token else { return }
            press.dismiss()
        }
    }

    /// 删除、复用或切出原生模式时移除系统交互。
    public static func detach(id: String) {
        guard #available(iOS 26.0, *) else { return }
        onMain { PreviewHost.instances.removeValue(forKey: id)?.detach() }
    }

    /// 不同步阻塞跨线程的 JS 回调。异步提交时若宿主已失效，用本次 token 通知释放。
    @available(iOS 26.0, *)
    private static func apply(id: String, token: String, _ work: @escaping (PreviewHost) -> Bool) -> Bool {
        if Thread.isMainThread {
            guard let host = PreviewHost.instances[id] else { return false }
            return work(host)
        }
        DispatchQueue.main.async {
            guard let host = PreviewHost.instances[id] else { return }
            if !work(host) { host.send?(token, "close", "") }
        }
        return true
    }

    /// 所有 UIKit 变更与回调都在主线程串行处理。
    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }
}

@available(iOS 26.0, *)
private final class PreviewHost: NSObject, UIContextMenuInteractionDelegate {
    static var instances: [String: PreviewHost] = [:]
    lazy var interaction = UIContextMenuInteraction(delegate: self)
    var send: ((String, String, String) -> Void)?
    var current: PreviewPress?

    /// 退场时原视图可能已重新接受触摸。旧动画完成时 finish 仍会校验按压身份。
    func prepare(token: String, menu: MioMenuSnapshot) -> Bool {
        guard interaction.view != nil else { return false }
        if let previous = current {
            guard previous.state == .ready || previous.state == .ending else { return false }
            finish(previous)
        }
        current = PreviewPress(token: token, menu: menu, host: self)
        return true
    }

    /// 先解除活动状态，再完成等待的子菜单回调，防止回调重入。
    func finish(_ press: PreviewPress) {
        guard current === press else { return }
        current = nil
        press.restoreLayers?()
        press.restoreLayers = nil
        press.cancelWaiting()
        send?(press.token, "close", "")
    }

    /// 宿主销毁时 JS 同步清理会话，不再发送异步回调。
    func detach() {
        send = nil
        if let press = current { finish(press) }
        interaction.dismissMenu()
        interaction.view?.removeInteraction(interaction)
    }

    /// 使用触发视图的默认预览。配置回调只读取已经提交的数据。
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                configurationForMenuAtLocation location: CGPoint) -> UIContextMenuConfiguration? {
        guard let press = current, press.state == .ready, let source = interaction.view else { return nil }
        press.state = .requested
        // 系统开始抬起原行时，下一行的底色可能遮住阴影。轻点和滚动不改层级。
        press.restoreLayers = press.raiseMenuLayers(from: source)
        let config = UIContextMenuConfiguration(identifier: press.token as NSString, previewProvider: nil) {
            [weak press] _ in press?.makeRoot()
        }
        config.preferredMenuElementOrder = .fixed
        // 系统可能在询问配置后放弃展示，此时没有退场回调。
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self, weak press] in
            guard let press, press.state == .requested else { return }
            self?.finish(press)
        }
        return config
    }

    /// 透明触发器的 CSS 圆角可能由内容裁剪实现，外层 CALayer 仍是直角。
    /// 进出场的可见范围和阴影都使用同一张卡片的轮廓。
    private func sourcePreview(_ configuration: UIContextMenuConfiguration) -> UITargetedPreview? {
        guard let press = current, press.matches(configuration), let source = interaction.view,
              source.window != nil, !source.bounds.isEmpty else { return nil }
        let bounds = source.bounds
        let limit = min(bounds.width, bounds.height) / 2
        let row = press.snapshot?.previewRow == true
        let fallback = row ? limit : source.layer.cornerRadius
        let radius = press.snapshot?.previewRadius ?? fallback
        let outline = UIBezierPath(roundedRect: bounds, cornerRadius: min(limit, max(0, radius)))
        let parameters = UIPreviewParameters()
        // UIKit 会用预览底色替换源视图自身的底色。行使用主题实底，普通卡片保留透明边缘。
        parameters.backgroundColor = row ? source.backgroundColor ?? .secondarySystemGroupedBackground : .clear
        parameters.visiblePath = outline
        parameters.shadowPath = outline
        return UITargetedPreview(view: source, parameters: parameters)
    }

    /// 抬起与归位使用同一个视图，按当前边界重新取值。
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
                                highlightPreviewForItemWithIdentifier identifier: NSCopying) -> UITargetedPreview? {
        sourcePreview(configuration)
    }

    func contextMenuInteraction(_ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
                                dismissalPreviewForItemWithIdentifier identifier: NSCopying) -> UITargetedPreview? {
        sourcePreview(configuration)
    }

    /// 仅实际开始展示才通知业务加载数据。
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                willDisplayMenuFor configuration: UIContextMenuConfiguration,
                                animator: UIContextMenuInteractionAnimating?) {
        guard let press = current, press.matches(configuration), press.state == .requested else { return }
        press.state = .visible
        send?(press.token, "open", "")
    }

    /// 只接受系统确认的预览点击，不把遮罩关闭当成选中卡片。
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                willPerformPreviewActionForMenuWith configuration: UIContextMenuConfiguration,
                                animator: UIContextMenuInteractionCommitAnimating) {
        guard let press = current, press.matches(configuration) else { return }
        animator.preferredCommitStyle = .dismiss
        send?(press.token, "preview-click", "")
    }

    /// 保留动作映射到动画结束，允许收起时的最后一个选择正常到达。
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                willEndFor configuration: UIContextMenuConfiguration,
                                animator: UIContextMenuInteractionAnimating?) {
        guard let press = current, press.matches(configuration), press.state != .ending else { return }
        press.state = .ending
        guard let animator else { finish(press); return }
        send?(press.token, "ending", "")
        animator.addCompletion { [weak self, weak press] in
            if let press { self?.finish(press) }
        }
    }
}

/// 每次触摸独立持有动作与异步回调。旧 UIAction 即使迟到也无法命中新菜单。
@available(iOS 26.0, *)
private final class PreviewPress: MioMenuActions {
    enum State { case ready, requested, visible, ending }
    let token: String
    var state = State.ready
    weak var host: PreviewHost?
    var restoreLayers: (() -> Void)?
    var snapshot: MioMenuSnapshot?
    var waiting: [String: ([UIMenuElement]) -> Void] = [:]
    var action: ((String, String) -> Void)?
    var interaction: UIContextMenuInteraction? { host?.interaction }
    var displayScale: CGFloat { interaction?.view?.traitCollection.displayScale ?? 1 }
    var isEnabled: Bool { host?.current === self }

    /// 将操作与本次按压绑定，原生菜单和按钮共用相同的选项路径。
    init(token: String, menu: MioMenuSnapshot, host: PreviewHost) {
        self.token = token
        snapshot = menu
        self.host = host
        action = { [weak host] event, path in host?.send?(token, event, path) }
    }

    /// UIKit 可以复制配置，按自定义标识核对本次展示。
    func matches(_ configuration: UIContextMenuConfiguration) -> Bool {
        configuration.identifier as? String == token
    }

    /// 仅刷新当前已展开的菜单，不打断预览或层级。
    func update(_ menu: MioMenuSnapshot) {
        guard state != .ending, let previous = snapshot, previous.levels != menu.levels else { return }
        snapshot = menu
        if state != .ready { refreshVisible(from: previous) }
    }

    /// 运行中图标不可用时结束当前展示，下次按压重新检查。
    func unavailable() { dismiss() }

    /// 等待中的配置直接释放，可见菜单等待系统的退场回调。
    func dismiss() {
        guard isEnabled, state != .ending else { return }
        if state == .visible { interaction?.dismissMenu() }
        else { host?.finish(self) }
    }
}
