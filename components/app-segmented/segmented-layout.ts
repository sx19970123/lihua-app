// 分段器·布局量测
import { nextTick } from 'vue'
import { readElementRect, readRectDimension } from '@/utils/components/measure'
import type { SegmentedContext } from './segmented-context'

export type SegmentedLayout = {
	measure : (refreshOrigin ?: boolean) => Promise<void>
	fitCells : () => void
	invalidate : () => void
}

export const createSegmentedLayout = (ctx : SegmentedContext) : SegmentedLayout => {
	let measureId = 0
	let earliestValidId = 0
	let fitId = 0

	const measure = async (refreshOrigin : boolean = false) : Promise<void> => {
		const element = ctx.groupEl.value
		const count = ctx.items.value.length
		const id = ++measureId
		// 新手势需要按下后的坐标。手势与尺寸观察器都可以提供这次测量。
		if (refreshOrigin) {
			ctx.groupStart = null
			earliestValidId = id
		}
		const rect = await readElementRect(element)
		if (id < earliestValidId || element !== ctx.groupEl.value || count !== ctx.items.value.length) return
		if (rect == null || count <= 0) return
		const length = ctx.props.vertical ? rect.height : rect.width
		const start = ctx.props.vertical ? rect.top : rect.left
		if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(start)) return
		earliestValidId = id
		ctx.segmentLength.value = length / count
		ctx.groupStart = start
	}

	const fitCells = () => {
		const id = ++fitId
		ctx.cellW.value = 0
		nextTick(() => {
			if (id !== fitId || ctx.owner == null) return
			uni.createSelectorQuery().in(ctx.owner)?.selectAll('.app-segmented-item')?.boundingClientRect()?.exec((ret : unknown[]) => {
				if (id !== fitId) return
				const rects = ret?.[0]
				if (!Array.isArray(rects)) return
				let width = 0
				for (const rect of rects) width = Math.max(width, readRectDimension(rect, 'width') ?? 0)
				ctx.cellW.value = Math.ceil(width)
				nextTick(() => { if (id === fitId) measure() })
			})
		})
	}

	const invalidate = () => {
		earliestValidId = ++measureId
		fitId++
	}

	return { measure, fitCells, invalidate }
}
