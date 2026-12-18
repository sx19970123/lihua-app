import type { Ref } from 'vue'
import type { createNumberTrack } from '@/shared/mio/motion/core/number-track'

export const PRESS_MS = 150
export const RESTORE_MS = 185

/** 按压和文字渐变都从当前进度继续，半途反向时按剩余距离缩短时长。 */
export function animateProgress(player: ReturnType<typeof createNumberTrack>, progress: Ref<number>,
	target: number, duration: number, done?: () => void) {
	const from = progress.value
	player.tween(from, target, Math.abs(target - from) * duration, value => {
		progress.value = value
	}, [1 / 3, 0, 2 / 3, 1], done)
}
