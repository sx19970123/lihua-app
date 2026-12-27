import { rubber, rubberDistance } from '@/utils/mio/damping'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import { PREVIEW_SLOP } from './hold'

// 跟手位移不超过浮层预留的屏幕边距。
const LIMIT = MIO_GAP_SM
const STIFFNESS = 0.24
const RETURN_SPRING = { stiffness: 420, damping: 30 }

/** 预览卡片按拖动距离计算阻尼，沿触点方向分配，斜向也不会超过上限。 */
export function createPreviewPan(write: (x: number, y: number) => void, instant: () => boolean) {
	let spring: ReturnType<typeof createNumberTrack> | undefined
	let x = 0
	let y = 0
	let baseX = 0
	let baseY = 0
	let dragging = false

	/** 位置不变时跳过样式写入。 */
	function paint(nextX: number, nextY: number) {
		if (x === nextX && y === nextY) return
		x = nextX
		y = nextY
		write(x, y)
	}

	/** 回弹途中再次抓住时，反推当前位置对应的拖动距离，避免起步跳动。 */
	function move(dx: number, dy: number, slop = PREVIEW_SLOP) {
		if (instant()) return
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

	/** 松手和进入菜单时，卡片都沿原方向回到中心。 */
	function release() {
		if (!dragging) return
		dragging = false
		const length = Math.hypot(x, y)
		if (length === 0) return
		const ux = x / length
		const uy = y / length
		spring ??= createNumberTrack()
		try {
			spring.tween(length, 0, 360, next => {
				if (next !== length) paint(ux * next, uy * next)
			}, RETURN_SPRING)
		} catch {
			reset()
		}
	}

	/** 立即释放旧弹层的动画，避免带到下一张卡片。 */
	function reset() {
		spring?.cancel()
		dragging = false
		paint(0, 0)
	}

	return { move, release, reset, moving: () => dragging || x !== 0 || y !== 0 }
}
