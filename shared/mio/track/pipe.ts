import type { MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'
import { edgeRanges, READOUT_EDGE } from './readout'

export type PipeNodes = { ports: UniElement[], cells: UniElement[] }

function pipeSmooth(t: MotionExpression) {
	return t.mul(t).mul(t.mul(-2).add(3))
}

/** 只在过渡区内求值。数字、标点混排时，最多影响相邻的三个字。 */
function proximity(distance: MotionExpression, reach: number, spacing?: MotionExpression) {
	return spacing ? distance.div(spacing.clamp(1, reach)).map([0, 1], [1, 0]) : distance.map([0, reach], [1, 0])
}

function glyphScale(squeeze: MotionExpression, upright?: boolean) {
	const along = squeeze.map([0, 1], [1, 1 - READOUT_EDGE.shrinkAlong])
	const across = squeeze.map([0, 1], [1, 1 - READOUT_EDGE.shrinkAcross])
	return upright ? { scaleX: across, scaleY: along } : { scaleX: along, scaleY: across }
}

/** 两端各保留清晰、柔化两层。按压、换字时不重建位移与逐字挤压的绑定。 */
export function bindValuePipe(s: MotionSceneBuilder, { ports, cells }: PipeNodes, options: {
	progress: MotionExpression
	/** 滑块使用排版字心。固定节拍的 Motion 演示按等距中心推算。 */
	offsets?: MotionExpression[]
	center?: MotionExpression | number
	label: { span: number, font: number, pitch: number, rotate?: boolean, upright?: boolean, split?: boolean }
	gap: number
	/** 两端共用布局原点时传入轨道全长。已经分别锚定两端时为零。 */
	extent: number
	vertical?: boolean
}) {
	const { progress, center = 0, label, gap, extent, vertical, offsets } = options
	const count = cells.length / 4
	if (ports.length !== 4 || !count || !Number.isInteger(count)) throw new Error('未取得全部读数字位')
	const { blur, scale } = edgeRanges(label.font, label.span)
	const travel = label.span + 2 * gap
	const offset = progress.mul(-travel).add(gap)
	// 排版字心按从左到右排列。两端共用同一对字心的间距，竖向旋转只改变取用方向。
	const step = READOUT_EDGE.scaleReach
	const spans = offsets?.map((x, i) => i >= step ? x.sub(offsets[i - step]) : undefined)
	for (let side = 0; side < 2; side++) {
		const depth = side ? progress.mul(-1).add(1) : progress
		const at = side && extent ? offset.add(extent) : offset
		const position = vertical ? { y: at } : { x: at }
		s.bind(ports[side * 2], position)
		// 省略或复杂字形保留原生整行排版，只平移裁切。
		if (label.split === false && !label.upright) {
			s.bind(ports[side * 2 + 1], { opacity: 0 })
			continue
		}
		s.bind(ports[side * 2 + 1], position)
		const direction = (side === 0) !== !!label.rotate ? 1 : -1
		const middle = depth.mul(-travel).add(travel / 2)
		const entry = depth.map([0, gap / travel], [0, 1])
		const edgeFade = pipeSmooth(entry)
		const ramp = pipeSmooth(depth.map([0, (gap + label.font / 2) / travel], [0, 1]))
		const edgeSqueeze = pipeSmooth(ramp)
		for (let i = 0; i < count; i++) {
			const clear = cells[side * 2 * count + i]
			const blurred = cells[(side * 2 + 1) * count + i]
			const glyph = offsets?.[i] ?? (typeof center === 'number' ? (i - center) * label.pitch
				: center.mul(-1).add(i).mul(label.pitch))
			const atGlyph = direction === 1 ? middle.add(glyph) : middle.sub(glyph)
			const distance = offsets ? s.when(offsets[i].gt(label.span / 2), scale, atGlyph) : atGlyph
			// when 只计算命中分支。越过管口的字共用端点值，只有过渡区内的字各自求曲线。
			const spacing = spans?.[direction === 1 ? i : i + step]
			const near = proximity(distance, blur, spacing)
			const inBlur = distance.lt(blur)
			const past = distance.lte(0)
			const blending = pipeSmooth(s.when(near.lt(entry), near, entry))
			const fade = s.when(inBlur, s.when(past, edgeFade, blending), 0)
			const squeeze = scale === blur ? fade : s.when(past, edgeSqueeze,
				s.when(distance.lt(scale), pipeSmooth(proximity(distance, scale, spacing).mul(ramp)), 0))
			const clearScale = glyphScale(squeeze, label.upright)
			const blurScale = scale === blur ? clearScale : {
				scaleX: s.when(inBlur, clearScale.scaleX, 1), scaleY: s.when(inBlur, clearScale.scaleY, 1)
			}
			const soft = fade.mul(fade)
			s.bind(clear, { ...clearScale, opacity: soft.mul(-1).add(1) })
			s.bind(blurred, { ...blurScale, opacity: soft })
		}
	}
}
