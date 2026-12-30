// 分段器·布局量测
import { nextTick } from 'vue'
import { readElementRect, readRectDimension } from '@/utils/mio/components/measure'
import type { SegmentedContext } from '../segmented-context'

export type SegmentedLayout = {
	measure : (refreshOrigin ?: boolean) => Promise<void>
	fitCells : () => void
	invalidate : () => void
}

export const createSegmentedLayout = (ctx : SegmentedContext) : SegmentedLayout => {
	let measureId = 0
	let earliestValidId = 0
	let fitId = 0
	let fitTimer: ReturnType<typeof setTimeout> | null = null

	/** 结束单项量测，迟到的回调不能覆盖新布局。 */
	function finishFit() {
		if (fitTimer != null) clearTimeout(fitTimer)
		fitTimer = null
		fitId++
	}

	/** 在组恢复有效宽度时补测内容宽度。 */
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
		const previous = ctx.segmentLength.value
		const next = length / count
		ctx.segmentLength.value = next
		if (previous > 0 && next !== previous) {
			ctx.gesture.rebase(next / previous)
			ctx.motion.resize(next / previous)
		}
		ctx.groupStart = start
		if (!ctx.ready.value && fitTimer == null) fitCells()
	}

	/** 清除旧的等宽约束，按自然宽度最大的段统一排版。 */
	function fitCells(retry = true) {
		if (fitTimer != null || ctx.owner == null || !ctx.items.value.length) return
		ctx.cellW.value = 0
		const id = ++fitId
		const count = ctx.items.value.length
		// 等待布局后只补测一次，仍不可用时等待尺寸变化或下次触摸。
		function failed() {
			if (id !== fitId) return
			finishFit()
			if (!retry || ctx.hidden.value) return
			fitTimer = setTimeout(() => {
				fitTimer = null
				fitCells(false)
			}, 32)
		}
		fitTimer = setTimeout(failed, 400)
		nextTick(() => {
			if (id !== fitId || ctx.owner == null) return
			try {
				const query = uni.createSelectorQuery().in(ctx.owner)?.selectAll('.mio-segmented-item')?.boundingClientRect()
				if (query == null) return failed()
				query.exec((ret : unknown[]) => {
					if (id !== fitId) return
					const rects = ret?.[0]
					if (!Array.isArray(rects) || rects.length !== count) return failed()
					let width = 0
					for (const rect of rects) {
						const size = readRectDimension(rect, 'width')
						if (size == null || size <= 0) return failed()
						width = Math.max(width, size)
					}
					finishFit()
					ctx.cellW.value = Math.ceil(width)
					const revision = fitId
					nextTick(() => { if (revision === fitId) measure() })
				})
			} catch {
				failed()
			}
		})
	}

	/** 切换布局或卸载时同时丢弃组量测与单项量测。 */
	const invalidate = () => {
		earliestValidId = ++measureId
		finishFit()
	}

	return { measure, fitCells, invalidate }
}
