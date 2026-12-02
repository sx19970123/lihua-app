// 内容量测：露头关闭位高度的初值、头部实高与左右槽自然宽、自动高度时的内容自然高度
import { readRectDimension } from '@/utils/components/measure'
import { computed, ref } from 'vue'
import type { ComputedRef } from 'vue'
import type { SheetContext } from '../sheet-context'

// 布局量测前的初值，与 index.uvue 里的把手、标题栏及关闭按钮尺寸对应。
const HANDLE_H = 48
const HEADER_H = 56
const SIDE_MIN = 44

export type SheetContent = {
	// 露头时关闭位的高度按头部形态与底部安全区取初值；头部形态变化后调用
	resetHeadH : () => void
	// 标题行左右槽的最小宽度样式
	sideStyle : ComputedRef<{ minWidth : string }>
	// 量头部实高、左右槽自然宽与（自动高度时）默认插槽内容的自然高度并应用
	fitLayout : (force ?: boolean, done ?: (() => void) | null) => void
	dispose : () => void
	// 重新量取并应用自动高度；打开后默认插槽内容变了，由调用方在 nextTick 后调
	fit : () => void
	fitBy : (delta : number) => void
}

export const createSheetContent = (ctx : SheetContext) : SheetContent => {
	// 默认插槽内容的自然高度（px，含底部安全区）；-1=还没量到
	let contentH = -1
	let fittedHeadH = 0
	const sideW = ref<number>(SIDE_MIN)

	// 页面内容区的底部安全区高度（px），与样式变量 --uni-safe-area-inset-bottom 同值
	const safeBottom = () : number => {
		// #ifdef APP
		return ctx.page?.safeAreaInsets.bottom ?? 0
		// #endif
		// #ifndef APP
		return uni.getWindowInfo().safeAreaInsets.bottom ?? 0
		// #endif
	}

	// 露头时关闭位的高度（px）=头部行高+底部安全区：初值按形态取样式常量，量测后更新
	const resetHeadH = () => {
		const rows = (ctx.showHandle.value ? HANDLE_H : 0) + (ctx.showHeader.value ? HEADER_H : 0)
		ctx.headH = Math.max(1, ctx.form.value.peek && rows > 0 ? rows + safeBottom() : rows)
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
		if (!forceFit && (ctx.motion.animating() || ctx.phase === 'drag')) {
			if (ctx.autoFit.value) ctx.fitPending = true
			return
		}

		const id = ++layoutId
		clearTimer()
		const autoFit = ctx.autoFit.value
		const form = ctx.form.value
		const rows = (ctx.showHandle.value ? HANDLE_H : 0) + (ctx.showHeader.value ? HEADER_H : 0)
		const current = () => !disposed && id === layoutId && revision === ctx.visibilityRevision
		const complete = () => {
			if (!current()) return
			const open = pendingOpen
			pendingOpen = null
			layoutId++
			open?.done()
		}
		const consume = (ret : unknown[] | null) => {
			if (!current()) return
			clearTimer()
			if (autoFit !== ctx.autoFit.value || form !== ctx.form.value) {
				fit(forceFit, null, tries)
				return
			}
			const head = readRectDimension(ret?.[0], 'height')
			const body = autoFit ? readRectDimension(ret?.[1], 'height') : null
			if ((rows > 0 && (head == null || head <= 0)) || (autoFit && body == null)) {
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
			const rects = ret?.[autoFit ? 2 : 1]
			if (Array.isArray(rects)) {
				let width = 0
				for (const rect of rects) width = Math.max(width, readRectDimension(rect, 'width') ?? 0)
				sideW.value = Math.max(SIDE_MIN, Math.ceil(width))
			}
			if (form.peek && head != null && head > 0) {
				ctx.headH = Math.max(1, Math.round(head) + safeBottom())
			}
			if (autoFit && body != null) {
				contentH = body
				fittedHeadH = head != null && head > 0 ? Math.ceil(head) : rows
				ctx.layout.setNatural(fittedHeadH + Math.ceil(contentH))
			}
			ctx.layout.refresh()
			complete()
		}

		try {
			const owner = ctx.owner
			const query = owner == null ? null : uni.createSelectorQuery().in(owner)
			if (query == null) {
				complete()
				return
			}
			query.select('.app-sheet-header').boundingClientRect()
			if (autoFit) query.select('.app-sheet-content').boundingClientRect()
			timer = setTimeout(() => consume(null), 200)
			query.selectAll('.app-sheet-side-inner').boundingClientRect().exec(consume)
		} catch {
			consume(null)
		}
	}

	const fitLayout = (force : boolean = false, done : (() => void) | null = null) => {
		fit(force, done, 0)
	}

	const dispose = () => {
		disposed = true
		layoutId++
		pendingOpen = null
		clearTimer()
	}

	// 重新量取并应用自动高度；打开后默认插槽内容变了，由调用方在 nextTick 后调
	const fitContent = () => {
		if (ctx.autoFit.value && ctx.shown.value) {
			fitLayout()
		}
	}

	// 内容过渡已有帧值时，无需重复量测头部和插槽。
	const fitBy = (delta : number) => {
		if (!ctx.autoFit.value || !ctx.shown.value || !isFinite(delta)) return
		if (contentH < 0 || pendingOpen != null || ctx.motion.animating() || ctx.phase === 'drag') {
			fitContent()
			return
		}
		layoutId++
		clearTimer()
		contentH = Math.max(0, contentH + delta)
		ctx.layout.setNatural(fittedHeadH + Math.ceil(contentH))
		ctx.layout.refresh()
	}

	return {
		resetHeadH,
		// 左右槽：最小宽度=两槽统一宽度，标题因此居中
		sideStyle : computed(() => ({ minWidth: sideW.value + 'px' })),
		fitLayout,
		dispose,
		fit : fitContent,
		fitBy
	}
}
