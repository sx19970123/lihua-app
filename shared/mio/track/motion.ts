import type { Ref } from 'vue'
import type { createSliderPlayback } from '@/utils/mio/slider-motion'

export const PRESS_MS = 150
export const RESTORE_MS = 185

/** 按压和文字渐变都从当前进度继续，半途反向时按剩余距离缩短时长。 */
export function animateProgress(player: ReturnType<typeof createSliderPlayback>, progress: Ref<number>,
	target: number, duration: number, done?: () => void) {
	const from = progress.value
	const time = Math.abs(target - from) * duration
	player.play(ms => {
		const t = time > 0 ? Math.min(1, ms / time) : 1
		progress.value = from + (target - from) * t * t * (3 - 2 * t)
		return t === 1
	}, done)
}
