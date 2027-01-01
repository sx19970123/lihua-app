import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import type { Ease } from '@/shared/mio/motion/types'
import { placeButtons, SIDE_L, SIDE_R } from './swipe-side'
import type { SwipeState } from '../swipe-context'

/** 整行位移和确认进度共用 Motion 采样，手势直接提交当前距离。 */
export function createSwipeMotion(state: SwipeState) {
	// 纯跟手和必要动效不需要轨道，首次播放回位或确认时再创建。
	let track: ReturnType<typeof createNumberTrack> | undefined
	let finish: (() => void) | undefined
	let phase = 0

	/** 只驱动当前可见侧。透明内容下方的绘制宽度始终等于实际位移。 */
	function draw(x: number, progress = phase) {
		state.currentX = Number.isFinite(x) ? x : 0
		phase = state.confirmation.value && state.currentX !== 0 ? Math.max(0, Math.min(1, progress)) : 0
		state.surface.move(state.currentX)
		if (state.currentX === 0) return
		const side = state.currentX > 0 ? SIDE_L : SIDE_R
		state.visibleSide.value = side
		placeButtons(state.layout.value.sides[side], Math.abs(state.currentX),
			state.confirmation.value, state.confirmWidth.value, phase, state.essential.value, state.surface.place)
	}

	/** 接管时从当前呈现位置继续，旧目标不再发完成通知。 */
	function stop() {
		track?.cancel()
		finish = undefined
	}

	/** 切到必要动效时落到当前目标，手指仍按住时只更新外观。 */
	function settle() {
		const complete = finish
		stop()
		if (complete) complete()
		else draw(state.currentX)
	}

	/** 松手速度换算为单位行程初速，收起时禁止穿过中线露出另一侧。 */
	function move(x: number, toPhase: number, velocity = 0, done?: () => void) {
		stop()
		const from = state.currentX
		const start = state.confirmation.value ? phase : 0
		const distance = x - from
		const confirming = toPhase > start
		const spring = velocity !== 0 || confirming || (x !== 0 && Math.abs(from) > Math.abs(x))
		const ease: Ease = spring ? {
			stiffness: 390, damping: 35,
			velocity: distance === 0 ? 0 : Math.max(0, Math.min(15, velocity / distance))
		} : 'outCubic'
		/** 先清除旧目标，允许完成回调同步发起下一次操作。 */
		function complete() {
			finish = undefined
			if (state.currentX !== x || phase !== (x === 0 ? 0 : toPhase)) draw(x, toPhase)
			done?.()
		}
		if (state.essential.value || (distance === 0 && start === toPhase)) return complete()
		finish = complete
		track ??= createNumberTrack()
		track.tween(0, 1, spring ? 340 : 260, progress => {
			const u = x === 0 ? Math.min(1, progress) : progress
			draw(from + distance * u, start + (toPhase - start) * u)
		}, ease, complete)
	}

	return { draw, move, stop, settle, get moving() { return finish != null } }
}

export type SwipeMotion = ReturnType<typeof createSwipeMotion>
