// 自然布局只读取成品面板的高度来同步手势行程。按头部露出的浮动面板单独量头部，左右槽按需对齐。
import { observeElementSize, readRectDimension } from '@/utils/mio/components/measure'
import { MIO_GAP_SM, MIO_HIT_SIZE } from '@/utils/mio/tokens'
import { computed, ref, watch } from 'vue'
import type { ComputedRef, Slots } from 'vue'
import type { SheetContext } from '../sheet-context'
import { fixedPeekHeight } from '../form/sheet-form'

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
	const needsHead = () => ctx.form.value.peek && fixedPeekHeight(ctx.props.peekHeight) == null
	const hasCustomTitle = () => ctx.showHeader.value && slots.title != null && needsHead()
	let customHeader = false

	// 页面内容区的底部安全区高度（px），与样式变量 --uni-safe-area-inset-bottom 同值
	const safeBottom = () : number => {
		let bottom = 0
		// #ifdef APP
		bottom = ctx.page?.safeAreaInsets?.bottom ?? 0
		// #endif
		// #ifndef APP
		try { bottom = uni.getWindowInfo().safeAreaInsets?.bottom ?? 0 } catch { return 0 }
		// #endif
		return Number.isFinite(bottom) ? Math.max(0, bottom) : 0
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
		if (ctx.pageHidden.value) return
		const forceFit = force || pendingOpen != null
		const sides = hasSides()
		const custom = sides || hasCustomTitle()
		if (!sides) sideW.value = SIDE_MIN
		if (!forceFit && (ctx.motion.animating() || ctx.phase === 'drag')) {
			if (ctx.autoFit.value || custom || customHeader) ctx.fitPending = true
			return
		}
		customHeader = custom

		const id = ++layoutId
		clearTimer()
		const autoFit = ctx.autoFit.value
		const form = ctx.form.value
		// 固定像素和全隐藏不依赖头部，直接使用配置，避免等待布局。
		const measureHead = needsHead()
		const current = () => !disposed && id === layoutId && revision === ctx.visibilityRevision
		const complete = () => {
			if (!current()) return
			// 首次取不到头部尺寸时，至少露出可操作的把手或标题栏。
			if (measureHead && ctx.headH <= 1) {
				ctx.headH = MIO_HIT_SIZE + (ctx.showHeader.value ? 2 * MIO_GAP_SM : 0) + safeBottom()
				ctx.layout.refresh(true)
			}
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
			if (measureHead) {
				ctx.headH = Math.max(1, Math.round(head) + safeBottom())
			}
			// 量测结果可能包含 transform，上提时不更新静止高度。
			if (panel != null && ctx.lift.value === 0) ctx.layout.setNatural(Math.ceil(panel))
			if (autoFit || measureHead) ctx.layout.refresh(measureHead)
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

	// 离页作废在途回调，保留待打开的目标。回到页面后由窗口同步重新量测。
	watch([ctx.shown, ctx.pageHidden], ([shown, hidden]) => {
		if (shown && !hidden) return
		if (!shown) pendingOpen = null
		layoutId++
		clearTimer()
	}, { flush: 'sync' })

	// 只观察可见的自然高度面板。插槽内的异步图片或子组件变化不一定触发 Sheet 的 onUpdated。
	let stopResize : (() => void) | null = null
	// #ifdef APP || WEB
	const panelEl = ctx.platform.panelEl!
	watch([ctx.shown, ctx.pageHidden, ctx.autoFit, panelEl], () => {
		stopResize?.()
		stopResize = null
		if (!ctx.shown.value || ctx.pageHidden.value || !ctx.autoFit.value || panelEl.value == null) return
		stopResize = observeElementSize(panelEl.value, () => {
			if (ctx.lift.value === 0 && !ctx.preparingPeek.value && pendingOpen == null) fitLayout()
		})
	}, { flush: 'post' })
	// #endif

	// 默认把手与内置标题只在首次显示、切换头部或窗口变化后量测。
	const afterUpdate = () => {
		if (pendingOpen != null || !ctx.shown.value || ctx.pageHidden.value) return
		// 上次使用了自定义头部时，移除最后一个插槽也要量一次。
		if ((ctx.autoFit.value && stopResize == null) || customHeader || hasSides() || hasCustomTitle()) {
			fitLayout()
		}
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
