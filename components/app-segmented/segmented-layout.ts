// 分段器·布局量测
import { nextTick } from 'vue'
import { readElementRect, readRectDimension } from '@/utils/components/measure'
import type { SegmentedContext } from './segmented-context'

export type SegmentedLayout = {
	measure : () => Promise<boolean>
	fitCells : () => void
	invalidate : () => void
}

export const createSegmentedLayout = (ctx : SegmentedContext) : SegmentedLayout => {
	let measureId = 0
	let fitId = 0

	const measure = async () : Promise<boolean> => {
		const element = ctx.groupEl.value
		const count = ctx.items.value.length
		const id = ++measureId
		const rect = await readElementRect(element)
		if (id !== measureId || element !== ctx.groupEl.value || count !== ctx.items.value.length) return false
		if (rect == null || count <= 0 || !Number.isFinite(rect.width) || rect.width <= 0 || !Number.isFinite(rect.left)) return false
		ctx.segW.value = rect.width / count
		ctx.groupLeft = rect.left
		return true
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
		measureId++
		fitId++
	}

	return { measure, fitCells, invalidate }
}
