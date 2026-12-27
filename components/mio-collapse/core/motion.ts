import type { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import type { Ease } from '@/shared/mio/motion/types'
import { MIO_GAP_MD } from '@/utils/mio/tokens'

const DEFAULT_EASE = { stiffness: 360, damping: 38 }
const MAX_REBOUND = 0.15

/** 非法时长回到默认值，显式 0 关闭动画。 */
export function collapseDuration(value?: number) {
	return value != null && Number.isFinite(value) && value >= 0 ? value : 360
}

/** 占位和透明度只向目标推进，轻微的弹性回落留给内容的位移。 */
export function createCollapseMotion(track: ReturnType<typeof createNumberTrack>,
	draw: (height: number, opacity: number, offset: number, revealed?: number, update?: boolean) => void, finish: () => void) {
	let height = 0
	let reveal = 1
	let shift = 1
	let edge: number | undefined
	let target = 0
	let boxTarget = 0
	let revealTarget = 0
	let progress = 0
	let showing = true
	let running = false

	/** 保存实际显示的采样值，下一次折返从这一帧接续。 */
	function paint(size: number, amount: number, position: number, update = false) {
		height = size
		reveal = amount
		shift = position
		draw(size, 1 - (1 - amount) ** 2, (position - 1) * MIO_GAP_MD,
			edge == null ? undefined : Math.min(size, edge), update)
	}

	/** 取消时保留已经显示的高度和内容位置。 */
	function stop() {
		running = false
		track.cancel()
	}

	/** 插槽换文前先遮住新内容，等待自然高度时仍保留原来的外框。 */
	function conceal() {
		edge = 0
		paint(height, 0, 0)
	}

	/** 揭示期间只扩到可见边界，已有的长列表不因限高先缩短再撑开。落位时使用全高。 */
	function aim(to: number, revealTo: number) {
		target = to
		boxTarget = Math.min(to, Math.max(height, revealTo))
		revealTarget = revealTo
	}

	/** 收起到零时才淡出，部分收起保留已经显示的内容。 */
	function move(to: number, revealTo: number, visible: boolean, duration: number, ease?: Ease) {
		stop()
		aim(to, revealTo)
		showing = visible
		const end = visible ? 1 : 0
		/** 完成和异常回退都恢复精确的终点。 */
		function settle() {
			running = false
			edge = undefined
			paint(target, end, end)
			finish()
		}
		if (duration === 0 || (height === to && (to === 0 || reveal === end))) return settle()
		const start = reveal, origin = shift
		progress = 0
		running = true
		try {
			track.tween(0, 1, duration, sample => {
				const value = Number.isFinite(sample) ? sample : 1
				const next = Math.max(progress, Math.min(1, value))
				// 只推进剩余距离的对应比例。途中改目标不会跳帧或重置时钟。
				const ratio = progress < 1 ? (next - progress) / (1 - progress) : 1
				progress = next
				const slide = Math.max(0, progress - MAX_REBOUND, Math.min(1 + MAX_REBOUND, value))
				// 内外层按同一进度推进，途中换行或调整揭示范围时都从当前帧接续。
				if (edge != null) edge += (revealTarget - edge) * ratio
				paint(height + (boxTarget - height) * ratio, start + (end - start) * progress,
					origin + (end - origin) * slide, value !== 0 && value !== 1)
			}, ease ?? DEFAULT_EASE, settle)
		} catch {
			// 无效的外部曲线不能让插槽停在半开状态。
			stop()
			settle()
		}
	}

	/** 只有内容显隐方向不变时才沿用时间线，避免把部分保留的内容淡出。 */
	function retarget(to: number, revealTo: number, visible: boolean) {
		if (!running || showing !== visible) return false
		// 强回弹时裁切可能已到终点，只剩位移回落。新高度需要从这里重新计算进度。
		if (progress === 1 && revealTarget !== revealTo) return false
		aim(to, revealTo)
		return true
	}

	/** 初次布局和量测失败时建立一个静止起点。 */
	function reset(size: number, visible: boolean) {
		stop()
		edge = undefined
		target = height = size
		shift = reveal = visible ? 1 : 0
	}

	return { move, retarget, stop, reset, conceal, get running() { return running } }
}
