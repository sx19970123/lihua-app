export const MODAL_LEAVE_MS = 180
export const SLIDE_BOTTOM_LEAVE_MS = 300
export const FADE_LEAVE_MS = 180

export type TransitionName = 'modal' | 'slide-bottom' | 'fade'

export const transitionLeaveMs: Record<TransitionName, number> = {
	modal: MODAL_LEAVE_MS,
	'slide-bottom': SLIDE_BOTTOM_LEAVE_MS,
	fade: FADE_LEAVE_MS
}

export type MotionPreset = 'rotate' | 'mirror' | 'move' | 'reset'

export const motionPresets: Record<MotionPreset, number> = {
	rotate: 300,
	mirror: 260,
	move: 380,
	reset: 220
}

/** 用各动作的缓动曲线计算进度，起止两端的速度均为零。 */
function easeMotion(preset: MotionPreset, time: number): number {
	if (preset === 'rotate') return (1 - Math.cos(time * Math.PI)) / 2
	// 淡切在渲染时单独计算透明度曲线。
	if (preset === 'reset') return time
	if (preset === 'mirror') return time * time * time * (10 + time * (-15 + 6 * time))
	// 临界阻尼弹簧在终点归一化，保留较长的减速段。
	const response = 8
	const elapsed = response * time
	return (1 - (1 + elapsed) * Math.exp(-elapsed)) /
		(1 - (1 + response) * Math.exp(-response))
}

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
		const progress = easeMotion(preset, time)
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
