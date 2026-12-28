import type { Ref } from 'vue'
import type { PagerSource } from '@/shared/mio/pager-link'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import type { MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'
import type { TabCell } from './tabs-layout'

export interface TabsPagerLayout {
	source: PagerSource
	cells: TabCell[]
	viewport: number
	limit: number
	line: number | null
	instant: boolean
	text: boolean
	basis: Readonly<Ref<number>>
	actual: Readonly<Ref<number>>
	selected: Readonly<Ref<number>>
}

export const TAB_MOVE = { duration: 180, ease: [1 / 3, 2 / 3, 2 / 3, 1] } as const
export const PILL_INSET_X = 2
const MIN_SPAN = .0001

export function stretchLimit(distance: number, width: number) {
	return Math.min(Math.abs(distance) * .42, width * .54, 27)
}

export function markerWidth(a: TabCell, b: TabCell, t: number, line: number | null, instant: boolean) {
	const base = line ?? Math.max(0, a.width + (b.width - a.width) * t - PILL_INSET_X * 2)
	return !t || instant ? base : base + stretchLimit(b.center - a.center, base) * Math.sin(Math.PI * t) ** 2
}

// 仅量测或样式改变时采样，整数页和半页精确通过原曲线。必要动效只插值两端。
function widths(layout: TabsPagerLayout) {
	const { cells, instant, line } = layout
	const points: number[] = [], sizes: number[] = []
	// 原生 map 最多 1024 个点。为末页留一个端点，每段用偶数等分保留半页峰值。
	const segments = Math.max(1, cells.length - 1)
	const pairs = Math.floor((1024 - 1) / (2 * segments))
	const steps = instant ? 1 : Math.max(2, Math.min(16, pairs * 2))
	for (let i = 0; i < cells.length; i++) {
		const next = cells[i + 1]
		for (let j = 0; j < (next ? steps : 1); j++) {
			const t = j / steps
			points.push(i + t)
			sizes.push(markerWidth(cells[i], next ?? cells[i], t, line, instant))
		}
	}
	return { points, sizes }
}

type BindTitles = (scene: MotionSceneBuilder, page: MotionExpression) => void
type SlotPosition = (page: number | null) => void

/** 使用轮播自己的 Motion 实例。控件之间只交接布局和操作边界，不传递逐帧位置。 */
export function attachTabsPager(layout: TabsPagerLayout, bar: UniElement, marker: UniElement | null,
	bindTitles: BindTitles, readScroll: (consume: boolean) => number | undefined, slot?: SlotPosition) {
	const { source, cells, viewport, limit, selected, instant } = layout
	const { fx } = source
	const indices = cells.map((_, i) => i)
	const centers = cells.map(cell => cell.center)
	const center = (p: MotionExpression) => p.map(indices, centers)
	const left = (x: MotionExpression) => x.sub(viewport / 2).clamp(0, limit)
	const curve = marker ? widths(layout) : null
	const basis = fx.value(layout.basis.value)

	// 手动浏览后从实测位置接续。拖动时逐渐消去偏移，点选时按剩余行程插值到目标。
	const held = fx.value(readScroll(false) ?? -1)
	const start = fx.value(selected.value), end = fx.value(selected.value)
	const bias = fx.value(0)
	function resume(from: number, to: number, actual: number) {
		const i = Math.floor(from)
		const a = centers[i], b = centers[Math.ceil(from)]
		if (a == null || b == null) return
		const x = a + (b - a) * (from - i)
		const centered = Math.max(0, Math.min(limit, x - viewport / 2))
		batchValues(fx, () => {
			held.set(-1)
			start.set(from)
			end.set(to)
			bias.set(actual - centered)
		})
	}
	function clearBias() {
		if (instant || Math.abs(bias.value) < .5) bias.set(0)
		else bias.to(0, TAB_MOVE)
	}
	const detach = source.attach({
		bind(s, page) {
			const midpoint = center(page)
			const auto = left(midpoint)
			const distance = page.sub(start).abs()
			const drag = auto.add(bias.mul(distance.mul(-1).add(1).clamp(0, 1))).clamp(0, limit)
			const span = end.sub(start).abs()
			const from = left(center(start)).add(bias)
			const progress = distance.div(span.clamp(MIN_SPAN, cells.length)).clamp(0, 1)
			const jump = from.add(left(center(end)).sub(from).mul(progress))
			const follow = s.when(bias.eq(0), auto, s.when(span.gt(MIN_SPAN), jump, drag))
			// 手动滚动期间保持上一条指令不变，避免页面继续移动时抢回滚动权。
			s.bind(bar, { scrollLeft: s.when(held.lt(0), follow, held) })
			if (marker && curve) {
				s.bind(marker, { x: midpoint.sub(basis.mul(.5)), scaleX: page.map(curve.points, curve.sizes).div(basis) })
			}
			bindTitles(s, page)
			// 只有自定义标题需要向模板提供连续权重。
			if (slot) s.onStep(page.mul(10000), step => slot(step / 10000))
		},
		begin(target) {
			// 上一次浏览的偏移尚未消退时，改选也要按当前滚动位置重新计算行程。
			const actual = readScroll(true) ?? (bias.value !== 0 ? layout.actual.value : undefined)
			if (actual == null && !slot) return
			const from = source.position()
			slot?.(from)
			if (actual != null) resume(from, target ?? from, actual)
		},
		settle() {
			// 短拖回原页时，手动浏览的偏移尚未消退。已在回中时让它自行完成。
			if (bias.target == null && bias.value !== 0) {
				const dragging = Math.abs(end.value - start.value) <= MIN_SPAN
				if (dragging && held.value < 0 && Math.abs(selected.value - start.value) < 1) clearBias()
				else bias.set(0)
			}
			slot?.(null)
		}
	})
	slot?.(source.position())
	return {
		basis,
		hold(actual: number) {
			bias.stop()
			if (limit) held.set(Math.max(0, actual))
		},
		recenter(actual: number) {
			readScroll(true)
			// 连点同一目标时选中值已经更新，页面可能仍在途中。
			const from = source.position()
			resume(from, from, actual)
			clearBias()
		},
		dispose() {
			detach()
			bias.stop()
			slot?.(null)
		}
	}
}
