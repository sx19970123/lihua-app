import type { MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'

type PipeGeometry = {
	length: number
	shape: { start: number, end: number, long: number }
	label: { span: number, font: number, pitch: number }
	gap: number
	fade: number
	speed: number
	snapAt: number
	snapMs: number
}

type PipeNodes = {
	thumb: UniElement
	fill: UniElement
}

function smooth(t: MotionExpression) {
	return t.mul(t).mul(t.mul(-2).add(3))
}

/** 仅用于已知往返轨迹。按距离反推到达阈值的时刻，吸附期间把手继续匀速走。 */
export function bindPipe(s: MotionSceneBuilder, ms: MotionExpression, nodes: PipeNodes, geometry: PipeGeometry,
	onDigit?: (percent: number) => void) {
	const { length, shape, label, gap, fade, speed, snapAt, snapMs } = geometry
	const { thumb, fill } = nodes
	const head = ms.map([0, 1800, 2000, 5000, 5200, 6400], [0.6, 0, 0, 1, 1, 0.6])
	const point = head.mul(length)
	const inset = shape.start - shape.long / 2
	s.bind(thumb, { x: point.add(inset) })
	s.bind(fill, { x: point.sub(length + shape.end), opacity: smooth(head.div(fade).clamp(0, 1)) })
	const percent = head.mul(100).add(2 * Number.EPSILON * 100)
	if (onDigit) s.onStep(percent, onDigit)

	const travel = label.span + 2 * gap
	function passage(arrival: number) {
		const start = arrival - (travel - inset) * 3000 / length
		const snap = start + snapAt * travel / speed * 3000 / length
		const push = ms.map([start, snap], [0, snapAt])
		const t = ms.map([snap, snap + snapMs], [0, 1])
		return push.add(t.mul(t.mul(-1).add(2)).mul(1 - snapAt))
	}
	const progress = passage(1800).sub(passage(5000))
	// 只在 9↔10 和 99↔100 的一档内平滑调整挤压中心。固定文字时始终按三个字符排布。
	const center = onDigit ? percent.map([9, 10, 99, 100], [0.5, 1, 1, 1.5]) : 1
	return { progress, center, label, gap, extent: length + shape.start + shape.end }
}
