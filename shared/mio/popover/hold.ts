import { toRaw } from 'vue'

// 自绘触发器和示例共用默认确认时长。
export const DEFAULT_HOLD_MS = 500

// 长按触发器和直接打开的上下文菜单共用目标比例，实际尺寸由浮层按可用空间收紧。
export const HOLD_PREVIEW_SCALE = 1.14
export const HOLD_LIFT_SCALE = 1.07

/** 按压阶段按放大比例淡入，副本接手时沿用已绘制的阴影浓度。 */
export function liftShadowOpacity(scale: number) {
	return Math.max(0, Math.min(1, (scale - 1) / (HOLD_LIFT_SCALE - 1)))
}

// 触发器、滑选和副本拖动共用按压容差，单位 px。
export const PREVIEW_SLOP = 5

// 同一控制器只登记正在按住或等待量测的触发器，常驻卡片不需要订阅。
type Hold = { value: unknown, cancel: () => void, onEnd?: () => void }
const holds = new WeakMap<object, Hold>()

/** 兄弟触发器可能收到不同的 Vue 代理，统一按原控制器取消。 */
export function cancelPopoverHold(controller: object) {
	holds.get(toRaw(controller))?.cancel()
}

/** 预读结果只保留到当前按压结束。直接查询其他条目不占用这次按压。 */
export function onPopoverHoldEnd(controller: object, value: unknown, cleanup: () => void) {
	const hold = holds.get(toRaw(controller))
	if (hold == null || !Object.is(hold.value, value)) return false
	hold.onEnd = cleanup
	return true
}

/** 旧触点的松手和卸载不能清掉新触点。 */
export function trackPopoverHold(controller: object, value: unknown, cancel: () => void, touchId: number | null) {
	const key = toRaw(controller)
	const hold: Hold = { value, cancel }
	holds.set(key, hold)
	// #ifdef WEB
	// 第二指可能落在其他控制器的卡片或按钮上，原卡收不到那次 touchstart。
	const view = touchId != null && typeof window !== 'undefined' ? window : null
	function onExtraTouch(event: TouchEvent) {
		if (event.touches.length < 2) return
		for (let i = 0; i < event.touches.length; i++) {
			if (event.touches[i].identifier === touchId) return cancel()
		}
	}
	view?.addEventListener('touchstart', onExtraTouch, { capture: true, passive: true })
	// #endif
	return () => {
		if (holds.get(key) !== hold) return
		holds.delete(key)
		hold.onEnd?.()
		// #ifdef WEB
		view?.removeEventListener('touchstart', onExtraTouch, { capture: true })
		// #endif
	}
}
