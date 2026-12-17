import type { Timeline } from '@/shared/mio/motion/index'
import { MIO_FADE_ENTER_MS, MIO_FADE_LEAVE_MS } from '@/utils/mio/tokens'
import type { MotionTransitionName } from './types'

export const transitionDurations = {
	modal: { enter: 320, leave: 280 },
	fade: { enter: MIO_FADE_ENTER_MS, leave: MIO_FADE_LEAVE_MS },
	'slide-bottom': { enter: 360, leave: 300 }
} as const

/** 仅新挂载时设置起点。折返时由 Motion 从上次显示的位置接管。 */
export function appendTransition(line: Timeline, node: UniElement, name: MotionTransitionName,
	show: boolean, fresh: boolean, height = 0, speed = 1) {
	const times = transitionDurations[name]
	const duration = (show ? times.enter : times.leave) / speed
	if (name === 'slide-bottom') {
		if (fresh) line.set(node, { opacity: 1, y: height }, 0)
		line.to(node, { y: show ? 0 : height, duration, ease: [.19, 1, .22, 1] }, 0)
	} else if (name === 'fade') {
		if (fresh) line.set(node, { opacity: 0 }, 0)
		line.to(node, { opacity: show ? 1 : 0, duration, ease: show ? 'ease-out' : 'ease-in' }, 0)
	} else {
		if (fresh) line.set(node, { opacity: 0, scale: 1.18 }, 0)
		line.to(node, { opacity: show ? 1 : 0, duration, ease: show ? [.33, 1, .67, 1] : [.33, .67, .67, 1] }, 0)
			.to(node, { scale: show ? 1 : 1.01, duration: show ? duration : 120 / speed,
				ease: show ? [.33, .9, .6, 1] : 'ease-out' }, 0)
	}
	return duration
}
