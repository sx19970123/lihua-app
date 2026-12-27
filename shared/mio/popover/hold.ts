import { toRaw } from 'vue'

// 长按触发器和直接打开的上下文菜单共用目标比例，实际尺寸由浮层按可用空间收紧。
export const HOLD_PREVIEW_SCALE = 1.14
// 触发器、滑选和副本拖动共用按压容差，单位 px。
export const PREVIEW_SLOP = 5

// 同一控制器只登记正在按住或等待量测的触发器，常驻卡片不需要订阅。
const holds = new WeakMap<object, () => void>()

/** 兄弟触发器可能收到不同的 Vue 代理，统一按原控制器取消。 */
export function cancelPopoverHold(controller: object) {
	holds.get(toRaw(controller))?.()
}

/** 旧触点的松手和卸载不能清掉新触点。 */
export function trackPopoverHold(controller: object, cancel: () => void) {
	const key = toRaw(controller)
	holds.set(key, cancel)
	return () => {
		if (holds.get(key) === cancel) holds.delete(key)
	}
}
