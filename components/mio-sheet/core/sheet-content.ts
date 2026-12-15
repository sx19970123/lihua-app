// 自然布局只读取成品面板的高度来同步手势行程。Peek 单独量头部，左右槽按需对齐。
import { observeElementSize, readRectDimension } from '@/utils/mio/components/measure'
import { MIO_HIT_SIZE } from '@/utils/mio/tokens'
import { computed, ref, watch } from 'vue'
import type { ComputedRef, Slots } from 'vue'
import type { SheetContext } from '../sheet-context'

// 头部左右操作区的最小占位宽度。
const SIDE_MIN = MIO_HIT_SIZE

export type SheetContent = {
	// 标题行左右槽的最小宽度样式
	sideStyle : ComputedRef<{ minWidth : string }>
	// 按当前形态和插槽量测并应用布局
	fitLayout : (force ?: boolean, done ?: (() => void) | null) => void
	dispose : () => void
	afterUpdate : () => void
}

export const createSheetContent = (ctx : SheetContext, slots : Slots) : SheetContent => {
	const sideW = ref<number>(SIDE_MIN)
	const hasSides = () => ctx.showHeader.value && (slots.left != null || slots.right != null)

	// 页面内容区的底部安全区高度（px），与样式变量 --uni-safe-area-inset-bottom 同值
	const safeBottom = () : number => {
		// #ifdef APP
		return ctx.page?.safeAreaInsets.bottom ?? 0
		// #endif
		// #ifndef APP
		return uni.getWindowInfo().safeAreaInsets.bottom ?? 0
		// #endif
	}

	let layoutId = 0
	let timer : number | null = null
	let disposed = false
	let pendingOpen : { revision : number, done : () => void } | null = null

	const clearTimer = () => {
		if (timer != null) {
			clearTimeout(timer)
			timer = null
		}
	}

	const fit = (force : boolean, done : (() => void) | null, tries : number) : void => {
		const revision = ctx.visibilityRevision
		if (disposed || !ctx.shown.value) return
		if (pendingOpen?.revision !== revision) pendingOpen = null
		if (done != null) pendingOpen = { revision, done }
		const forceFit = force || pendingOpen != null
		const sides = hasSides()
		if (!sides) sideW.value = SIDE_MIN
		if (!forceFit && (ctx.motion.animating() || ctx.phase === 'drag')) {
			if (ctx.autoFit.value || sides) ctx.fitPending = true
			return
		}

		const id = ++layoutId
		clearTimer()
		const autoFit = ctx.autoFit.value
		const form = ctx.form.value
		const measureHead = form.peek
		const current = () => !disposed && id === layoutId && revision === ctx.visibilityRevision
		const complete = () => {
			if (!current()) return
			const open = pendingOpen
			pendingOpen = null
			layoutId++
			open?.done()
		}
		if (!autoFit && !measureHead && !sides) {
			complete()
			return
		}
		const consume = (ret : unknown[] | null) => {
			if (!current()) return
			clearTimer()
			if (autoFit !== ctx.autoFit.value || form !== ctx.form.value || sides !== hasSides()) {
				fit(forceFit, null, tries)
				return
			}
			// 与下方查询顺序一致。固定高度只量两侧时，结果从第 0 项开始。
			let index = 0
			const head = measureHead ? readRectDimension(ret?.[index++], 'height') : 0
			const panel = autoFit ? readRectDimension(ret?.[index++], 'height') : null
			const rects = sides ? ret?.[index] : null
			if (head == null || (measureHead && head <= 0) || (autoFit && (panel == null || panel <= 0))
				|| (!measureHead && !autoFit && (!Array.isArray(rects) || rects.length === 0))) {
				if (forceFit && tries < 3) {
					layoutId++
					timer = setTimeout(() => {
						timer = null
						if (!disposed && revision === ctx.visibilityRevision) fit(true, null, tries + 1)
					}, 32)
				} else {
					complete()
				}
				return
			}
			if (Array.isArray(rects)) {
				let width = 0
				for (const rect of rects) width = Math.max(width, readRectDimension(rect, 'width') ?? 0)
				sideW.value = Math.max(SIDE_MIN, Math.ceil(width))
			}
			if (form.peek) {
				ctx.headH = Math.max(1, Math.round(head) + safeBottom())
			}
			// 上提时面板底部带临时留白，不把阻尼行程计入静止高度。
			if (panel != null && ctx.lift.value === 0) ctx.layout.setNatural(Math.ceil(panel))
			if (autoFit || measureHead) ctx.layout.refresh()
			complete()
		}

		try {
			const owner = ctx.owner
			const query = owner == null ? null : uni.createSelectorQuery().in(owner)
			if (query == null) {
				complete()
				return
			}
			if (measureHead) query.select('.mio-sheet-header').boundingClientRect()
			if (autoFit) query.select('.mio-sheet-panel').boundingClientRect()
			if (sides) query.selectAll('.mio-sheet-side-inner').boundingClientRect()
			timer = setTimeout(() => consume(null), 200)
			query.exec(consume)
		} catch {
			consume(null)
		}
	}

	const fitLayout = (force : boolean = false, done : (() => void) | null = null) => {
		fit(force, done, 0)
	}

	// 只观察可见的自然高度面板。插槽内的异步图片或子组件变化不一定触发 Sheet 的 onUpdated。
	let stopResize : (() => void) | null = null
	// #ifdef APP || WEB
	const panelEl = ctx.platform.panelEl!
	watch([ctx.shown, ctx.autoFit, panelEl], () => {
		stopResize?.()
		stopResize = null
		if (!ctx.shown.value || !ctx.autoFit.value || panelEl.value == null) return
		stopResize = observeElementSize(panelEl.value, () => {
			if (ctx.lift.value === 0 && !ctx.preparingPeek.value && pendingOpen == null) fitLayout()
		})
	}, { flush: 'post' })
	// #endif

	const afterUpdate = () => {
		if (pendingOpen != null || (stopResize != null && !ctx.form.value.peek && !hasSides())) return
		fitLayout()
	}

	const dispose = () => {
		disposed = true
		stopResize?.()
		layoutId++
		pendingOpen = null
		clearTimer()
	}

	return {
		sideStyle : computed(() => ({ minWidth: sideW.value + 'px' })),
		fitLayout,
		afterUpdate,
		dispose
	}
}
