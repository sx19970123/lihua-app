import type { MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'
import { READOUT_EDGE } from './readout'

export type PipeNodes = { ports: UniElement[], cells: UniElement[] }

function pipeSmooth(t: MotionExpression) {
	return t.mul(t).mul(t.mul(-2).add(3))
}

/** 两端各保留清晰、柔化两层。按压、换字时不重建位移与逐字挤压的绑定。 */
export function bindValuePipe(s: MotionSceneBuilder, { ports, cells }: PipeNodes, options: {
	progress: MotionExpression
	center: MotionExpression | number
	pitch?: MotionExpression
	label: { span: number, font: number, pitch: number, rotate?: boolean, upright?: boolean }
	gap: number
	/** 两端共用布局原点时传入轨道全长。已经分别锚定两端时为零。 */
	extent: number
	vertical?: boolean
}) {
	const { progress, center, label, gap, extent, vertical, pitch } = options
	const count = cells.length / 4
	if (ports.length !== 4 || !count || !Number.isInteger(count)) throw new Error('未取得全部读数字位')
	const travel = label.span + 2 * gap
	const offset = progress.mul(-travel).add(gap)
	// 读数在端部留白内保持清晰，越过边缘后按已裁掉的比例混合两层。
	const blurRange = [gap / travel, (gap + label.span * READOUT_EDGE.blurAt) / travel]
	for (let side = 0; side < 2; side++) {
		const depth = side ? progress.mul(-1).add(1) : progress
		const at = side && extent ? offset.add(extent) : offset
		const position = vertical ? { y: at } : { x: at }
		const alpha = depth.mul(-0.35).add(1)
		const soft = pipeSmooth(depth.map(blurRange, [0, 1]))
		s.bind(ports[side * 2], { ...position, opacity: alpha.mul(soft.mul(-1).add(1)) })
		s.bind(ports[side * 2 + 1], { ...position, opacity: alpha.mul(soft) })
		const direction = (side === 0) !== !!label.rotate ? 1 : -1
		const middle = depth.mul(-travel).add(travel / 2)
		const entry = depth.mul(travel / gap).clamp(0, 1)
		for (let i = 0; i < count; i++) {
			const offset = typeof center === 'number' ? (i - center) * label.pitch
				: center.mul(-1).add(i).mul(pitch ?? label.pitch)
			const distance = direction === 1 ? middle.add(offset) : middle.sub(offset)
			const near = distance.div(-label.font * 1.4).add(1).clamp(0, 1)
			// min(entry, near)，与 valueGlyphs 使用相同的管口距离和两个方向的收缩幅度。
			const squeeze = pipeSmooth(entry.sub(entry.sub(near).clamp(0, 1)))
			const along = squeeze.mul(-READOUT_EDGE.shrinkAlong).add(1)
			const across = squeeze.mul(-READOUT_EDGE.shrinkAcross).add(1)
			const scale = label.upright ? { scaleX: across, scaleY: along } : { scaleX: along, scaleY: across }
			s.bind(cells[side * 2 * count + i], scale)
			s.bind(cells[(side * 2 + 1) * count + i], scale)
		}
	}
}
