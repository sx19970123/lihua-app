import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { IconMotion } from './types'

// 射出角度、飞行半径、图标直径、发射时间差。末项可指定按钮带文字时的避让角度。
const rays = [
	[-148, 40, 8, 0], [-34, 46, 10, 22, -42], [-71, 44, 7, 5, -82],
	[-112, 50, 11, 16], [10, 37, 7, 0, 45], [156, 33, 6, 30]
]

/** 按整个图标的可见宽度缩放轨迹，保留左右成对的发射方向。 */
export function particlePaths(motion: IconMotion, delay: number, size: number, hasLabel = false) {
	const reaction = motion.kind === 'like' || motion.kind === 'favorite'
	const labeled = reaction && hasLabel
	const count = Number.isFinite(motion.particles) ? Math.max(0, Math.trunc(motion.particles!)) : 0
	const start = delay + (motion.kind === 'like' ? 42 : reaction ? 55 : 122)
	const ratio = size / (reaction ? 26 : 34) * (reaction ? .78 : 1)
	const order = reaction ? [0, 3, 2, 1, 4, 5] : [0, 1, 2, 3, 4, 5]
	return order.slice(0, count).map((ray, index) => {
		const [degrees, radius, diameter, lag, labelDegrees] = rays[ray]
		const angle = (labeled && labelDegrees != null ? labelDegrees : degrees) * Math.PI / 180
		// 标签可能换行，粒子右缘始终留在图标和文字之间的间距内。
		const x = radius * ratio * Math.cos(angle)
		const right = size / 2 + MIO_GAP_SM - diameter * ratio / 2
		const duration = reaction ? 385 + lag * 2 : 445 + lag * 1.85
		return {
			x: labeled ? Math.min(x, right) : x, y: radius * ratio * Math.sin(angle),
			zoom: diameter * ratio / size, turn: index % 2 ? 1 : -1, ratio,
			start: start + lag, duration
		}
	})
}

/** 粒子先向外减速飞出，再随重力落下。外框与主图标等大，缩放不改变字体行盒。 */
export function particleStyle(path: ReturnType<typeof particlePaths>[number], elapsed: number) {
	const t = Math.min(1, Math.max(0, (elapsed - path.start) / path.duration))
	const distance = 1 - .78 * (1 - t) ** 2.7
	const x = path.x * distance
	const y = path.y * distance + path.ratio * (22 * t * t - 3)
	const turn = path.turn * (10 + t * 105)
	const zoom = path.zoom * (t < .23
		? .35 + .75 * Math.sin(t / .23 * Math.PI / 2)
		: 1.1 * (1 - ((t - .23) / .77) ** 1.5))
	return {
		transform: 'translate(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px) rotate(' + turn.toFixed(2) + 'deg) scale(' + zoom.toFixed(4) + ')',
		opacity: Math.min(1, t * 8, (1 - t) * 2.1)
	}
}
