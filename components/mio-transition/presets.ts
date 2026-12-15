import { MIO_FADE_ENTER_MS, MIO_FADE_LEAVE_MS } from '@/utils/mio/tokens'
import * as rotate from './effects/rotate'
import * as mirror from './effects/mirror'
import * as move from './effects/move'
import * as reset from './effects/reset'

export const MODAL_ENTER_MS = 320
export const MODAL_LEAVE_MS = 280
export const SLIDE_BOTTOM_ENTER_MS = 360
export const SLIDE_BOTTOM_LEAVE_MS = 300
export const FADE_LEAVE_MS = MIO_FADE_LEAVE_MS

export type TransitionName = 'modal' | 'slide-bottom' | 'fade'

// 与 effects 下各预设的入场时长一致。
export const transitionEnterMs: Record<TransitionName, number> = {
	modal: MODAL_ENTER_MS,
	'slide-bottom': SLIDE_BOTTOM_ENTER_MS,
	fade: MIO_FADE_ENTER_MS
}

export const transitionLeaveMs: Record<TransitionName, number> = {
	modal: MODAL_LEAVE_MS,
	'slide-bottom': SLIDE_BOTTOM_LEAVE_MS,
	fade: FADE_LEAVE_MS
}

export type MotionPreset = 'rotate' | 'mirror' | 'move' | 'reset'

export const motionPresets: Record<MotionPreset, number> = {
	rotate: rotate.duration,
	mirror: mirror.duration,
	move: move.duration,
	reset: reset.duration
}

const easing = { rotate: rotate.ease, mirror: mirror.ease, move: move.ease, reset: reset.ease }

/** 播放可取消的原地过渡，将缓动后的进度交给调用方。 */
export function playMotion(preset: MotionPreset, render: (progress: number) => void): () => void {
	const start = Date.now()
	const duration = motionPresets[preset]
	let frame: ReturnType<typeof setTimeout> | number | null = null

	/** App 和 Web 对齐刷新帧，小程序用定时器推进。 */
	function schedule() {
		// #ifdef APP || WEB
		frame = requestAnimationFrame(tick)
		// #endif
		// #ifndef APP || WEB
		frame = setTimeout(tick, 16)
		// #endif
	}

	/** 更新当前帧，结束时精确落到目标值。 */
	function tick() {
		const time = Math.min(1, Math.max(0, (Date.now() - start) / duration))
		const progress = easing[preset](time)
		if (time < 1) schedule()
		else frame = null
		render(progress)
	}

	schedule()
	return () => {
		if (frame == null) return
		// #ifdef APP || WEB
		cancelAnimationFrame(frame as number)
		// #endif
		// #ifndef APP || WEB
		clearTimeout(frame)
		// #endif
		frame = null
	}
}
