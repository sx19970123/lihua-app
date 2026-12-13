import { rubber, rubberDistance } from '@/utils/mio/damping'
import { createSpringControl } from '@/utils/mio/spring'
import { MIO_GAP_SM } from '@/utils/mio/tokens'

// 跟手位移不超过浮层预留的屏幕边距。容差与列表按压反馈一致，单位 px。
export const PREVIEW_SLOP = 5
const LIMIT = MIO_GAP_SM
const STIFFNESS = 0.24

/** 卡片和菜单共用一根弹簧。按拖动距离计算阻尼，沿触点方向分配，斜向也不会超过上限。 */
export function createPreviewPan(write: (x: number, y: number) => void, onReturn: () => void) {
	let spring: ReturnType<typeof createSpringControl> | null = null
	let x = 0
	let y = 0
	let baseX = 0
	let baseY = 0
	let dragging = false

	/** 只写共同父层，不干扰卡片抬升和菜单展开。 */
	function paint(nextX: number, nextY: number) {
		if (x === nextX && y === nextY) return false
		x = nextX
		y = nextY
		write(x, y)
		return true
	}

	/** 回弹途中再次抓住时，反推当前位置对应的拖动距离，避免起步跳动。 */
	function move(dx: number, dy: number, slop = PREVIEW_SLOP) {
		if (!dragging) {
			// 刚离开菜单时位移为零，让尚未结束的回弹继续，等手指再动才接手。
			if (dx === 0 && dy === 0) return
			dragging = true
			spring?.cancel()
			const length = Math.hypot(x, y)
			const factor = length > 0 ? rubberDistance(length, LIMIT, STIFFNESS) / length : 0
			baseX = x * factor
			baseY = y * factor
		}
		const distance = Math.hypot(dx, dy)
		const ratio = distance > slop ? 1 - slop / distance : 0
		const rawX = baseX + dx * ratio
		const rawY = baseY + dy * ratio
		const length = Math.hypot(rawX, rawY)
		const gain = length > 0 ? rubber(length, LIMIT, STIFFNESS) / length : 0
		paint(rawX * gain, rawY * gain)
	}

	/** 松手和进入菜单都沿原方向回到中心。回弹中仍需跟踪指下的菜单行。 */
	function release() {
		if (!dragging) return
		dragging = false
		const length = Math.hypot(x, y)
		if (length === 0) return
		const ux = x / length
		const uy = y / length
		if (spring == null) spring = createSpringControl(420, 30, 0.05, 2, true)
		spring.run(length, 0, 0, next => {
			if (next !== length && paint(ux * next, uy * next)) onReturn()
		})
	}

	/** 立即释放旧弹层的动画，避免带到下一张卡片。 */
	function reset() {
		spring?.cancel()
		dragging = false
		paint(0, 0)
	}

	return { move, release, reset, x: () => x, y: () => y, moving: () => dragging || x !== 0 || y !== 0 }
}

export type PreviewPan = ReturnType<typeof createPreviewPan>
