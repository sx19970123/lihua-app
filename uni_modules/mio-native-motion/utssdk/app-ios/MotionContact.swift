import UIKit
import UIKit.UIGestureRecognizerSubclass

enum MotionClaim { case pending, accept, yield }

protocol MotionContactHandler: AnyObject {
    func contact(_ point: CGPoint, at time: Double) -> MotionClaim
    func move(_ point: CGPoint, at time: Double) -> MotionClaim
    func end(at time: Double, cancelled: Bool)
}

/// 用窗口坐标保留抓取偏移。等待方向时不占用父滚动视图，取消和系统重置只通知一次。
final class MotionContact: UIGestureRecognizer {
    weak var handler: MotionContactHandler?
    private weak var finger: UITouch?
    private var tracking = false

    init() {
        super.init(target: nil, action: nil)
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard !tracking, touches.count == 1, let touch = touches.first, let handler = handler else { return }
        finger = touch
        tracking = true
        apply(handler.contact(touch.location(in: nil), at: touch.timestamp))
    }

    private func apply(_ claim: MotionClaim) {
        guard tracking, handler != nil else { return }
        switch claim {
        case .pending: break
        case .yield:
            tracking = false
            state = state == .possible ? .failed : .cancelled
        case .accept:
            state = state == .possible ? .began : .changed
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard tracking, let touch = finger, touches.contains(touch), let handler = handler else { return }
        apply(handler.move(touch.location(in: nil), at: touch.timestamp))
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        guard tracking, let touch = finger, touches.contains(touch), let handler = handler else { return }
        apply(handler.move(touch.location(in: nil), at: touch.timestamp))
        guard tracking else { return }
        tracking = false
        handler.end(at: touch.timestamp, cancelled: false)
        if self.handler != nil { state = state == .possible ? .failed : .ended }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        guard tracking, let touch = finger, touches.contains(touch) else { return }
        tracking = false
        handler?.end(at: touch.timestamp, cancelled: true)
        if handler != nil { state = state == .possible ? .failed : .cancelled }
    }

    override func reset() {
        let active = tracking
        tracking = false
        finger = nil
        if active { handler?.end(at: CACurrentMediaTime(), cancelled: true) }
        super.reset()
    }

    func detach() {
        tracking = false
        handler = nil
        view?.removeGestureRecognizer(self)
    }
}
