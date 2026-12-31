import type { Motion, MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'
import { pageProgress, type PageRange, type PageWindow } from './window'
import { markIndex, type IndicatorLayout } from './indicator-layout'

export interface IndicatorBinding {
	sync(frame: PageWindow): void
	bind(scene: MotionSceneBuilder, progress: MotionExpression): void
}

interface Marks {
	strip: UniElement
	cursor: UniElement
	leading: UniElement
	stem: UniElement
	trailing: UniElement
}

/** 整体跟随越界量的四分之一，其余位移拉开刻度间距，触摸区保持原位。 */
export function bindIndicatorPull(scene: MotionSceneBuilder, layout: IndicatorLayout, scale: MotionExpression,
	pull: MotionExpression, shell: UniElement, content: UniElement, ticks: UniElement[], guide: UniElement | null) {
	const { vertical, span, pullLimit } = layout
	const follow = pull.mul(.25)
	const stretch = pull.sub(follow).abs()
	// 两端位移的平均值决定中心，差值决定背景伸长量。
	const shift = pull.add(follow).mul(.5).mul(scale)
	const along = stretch.div(span).add(1).mul(scale)
	const cross = stretch.mul(-.08 / pullLimit).add(1).mul(scale)
	scene.bind(shell, {
		x: vertical ? 0 : shift, y: vertical ? shift : 0,
		scaleX: vertical ? cross : along, scaleY: vertical ? along : cross
	})
	// 先抵消横截面的压缩，避免裁掉圆点边缘。数字整体复原，刻度则各自在原中心复原。
	const keepLength = scale.div(along)
	const keepThickness = scale.div(cross)
	const main = guide ? 1 : keepLength
	scene.bind(content, {
		scaleX: vertical ? keepThickness : main, scaleY: vertical ? main : keepThickness
	})
	if (!guide) return
	const shape = vertical ? { scaleY: keepLength } : { scaleX: keepLength }
	for (const tick of ticks) scene.bind(tick, shape)
	scene.bind(guide, shape)
}

/** 亮条由圆端和中段组成。只缩放中段，圆点拉开时两个端点仍是正圆。 */
export function indicatorBinding(fx: Motion, layout: IndicatorLayout, range: PageRange, nodes: Marks,
	essential: boolean): IndicatorBinding {
	const { step, vertical, thickness, length, windowed } = layout
	const current = fx.value(0), previous = fx.value(0), next = fx.value(0)
	const left = fx.value(0), right = fx.value(0)
	return {
		sync(frame) {
			const source = frame.index - range.min
			const before = pageProgress(frame, range, -1)
			const after = pageProgress(frame, range, 1)
			current.set(markIndex(layout, source))
			previous.set(markIndex(layout, before))
			next.set(markIndex(layout, after))
			left.set(before - source)
			right.set(after - source)
		},
		bind(scene, progress) {
			const t = progress.abs()
			const back = progress.clamp(-1, 0).mul(-1)
			const forward = progress.clamp(0, 1)
			const delta = previous.sub(current).mul(back).add(next.sub(current).mul(forward))
			// 远跳和循环首尾在两端交接，避免高亮扫过并未浏览的中间页。
			const wideLeft = left.abs().sub(1).clamp(0, 1)
			const wideRight = right.abs().sub(1).clamp(0, 1)
			const cross = (p: MotionExpression) => p.map([0, .45, .55, 1], [0, 0, 1, 1]).sub(p)
			const jump = previous.sub(current).mul(wideLeft).mul(cross(back))
				.add(next.sub(current).mul(wideRight).mul(cross(forward)))
			const center = delta.add(jump).add(current).mul(step)
			const blend = (p: MotionExpression) => p.map([0, .45, .55, 1], [0, 1, 1, 0])
			const alpha = wideLeft.mul(blend(back)).add(wideRight.mul(blend(forward))).mul(-1).add(1)
			const growth = essential ? t.mul(0) : t.mul(t.mul(-1).add(1)).mul(step * 2).mul(alpha)
			const extension = growth.add(length - thickness)
			const shift = extension.mul(.5)
			const axis = (v: MotionExpression) => vertical ? { x: 0, y: v } : { x: v, y: 0 }
			scene.bind(nodes.cursor, { ...axis(center), opacity: alpha })
			scene.bind(nodes.leading, axis(shift.mul(-1)))
			scene.bind(nodes.trailing, axis(shift))
			const span = extension.div(thickness)
			scene.bind(nodes.stem, { scaleX: vertical ? 1 : span, scaleY: vertical ? span : 1 })
			// 窗口内部由底下的刻度移动一档，定点的高亮仍然跟随翻页拉伸。
			const scroll = windowed ? left.sub(previous).add(current).mul(wideLeft.sub(1)).mul(back)
				.add(right.sub(next).add(current).mul(wideRight.sub(1)).mul(forward)).mul(step) : 0
			scene.bind(nodes.strip, { x: vertical ? 0 : scroll, y: vertical ? scroll : 0 })
		}
	}
}
