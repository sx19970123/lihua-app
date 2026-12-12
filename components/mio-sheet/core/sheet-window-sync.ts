import { nextTick, watch } from 'vue'
import { isWideWindow } from '@/utils/mio/form-factor'
import type { SheetContext } from '../sheet-context'

// 第 3 级适配。宽窗优先使用页面实高，手机上避开输入法的临时尺寸变化。
export function watchSheetWindow(ctx : SheetContext) {
	let disposed = false
	// 已关闭的 Peek 也要感知从居中窗口切回贴底的变化。
	const needsWindow = () => ctx.shown.value || ctx.props.mode === 'peek'
	// 几何改变后对齐当前开合目标。
	const onWindowResize = (includeHeight : boolean = false) => {
		if (disposed || !needsWindow() || !ctx.layout.syncToWindow(includeHeight)) {
			return
		}
		if (!ctx.shown.value) return
		if (ctx.phase === 'drag') {
			ctx.dragTouchId = null
			ctx.mode = 'none'
			ctx.motion.slideTo(ctx.opened.value)
		} else {
			// 窗口几何更新后，停在关闭位的露头也要按新高度对齐。
			ctx.motion.realign()
		}
		nextTick(() => {
			if (!disposed) ctx.content.fitLayout(true)
		})
	}
	// 宽屏且未显示键盘时，单独的高度变化也会影响卡片居中。
	const heightCounts = () : boolean => {
		const ff = ctx.formFactor
		return ff.keyboardH.value <= 0 && isWideWindow(ff.screenWidth.value, ff.screenHeight.value)
	}
	let resizeTimer : number | null = null
	let resizeCheck : number | null = null
	// 同一轮只重新量测一次。
	const scheduleResize = (delay : number, includeHeight : boolean) => {
		if (resizeTimer == null) {
			resizeTimer = setTimeout(() => {
				resizeTimer = null
				onWindowResize(includeHeight)
			}, delay)
		}
	}
	// 下一轮先测宽度，待键盘事件到达后复核高度。
	const onResizeSignal = () => {
		scheduleResize(0, false)
		if (resizeCheck != null) {
			clearTimeout(resizeCheck)
		}
		resizeCheck = setTimeout(() => {
			resizeCheck = null
			scheduleResize(0, heightCounts())
		}, 150)
	}
	watch(ctx.formFactor.events, () => {
		if (needsWindow()) onResizeSignal()
	})

	// 宽窗仅在连续两次量到高度变化时重新居中。
	let pollTimer : number | null = null
	let pollDiff = 0
	watch(ctx.shown, (v : boolean) => {
		if (v) {
			onResizeSignal()
		}
	})
	watch(() => ctx.shown.value && heightCounts(), (enabled : boolean) => {
		if (enabled) {
			if (pollTimer == null) {
				pollTimer = setInterval(() => {
					const w = ctx.win.value
					if (w == null) {
						return
					}
					// App 取页面内容区的高（比 getWindowInfo 的读数新），其余端取 windowHeight
					const nowH = (ctx.page?.pageBody?.height ?? uni.getWindowInfo().windowHeight) as number
					pollDiff = nowH != w.height ? pollDiff + 1 : 0
					onWindowResize(pollDiff >= 2 && heightCounts())
				}, 500)
			}
		} else if (pollTimer != null) {
			clearInterval(pollTimer)
			pollTimer = null
			pollDiff = 0
		}
	})

	// 卸载时取消所有已排期的量测。
	return () => {
		disposed = true
		if (resizeTimer != null) clearTimeout(resizeTimer)
		if (resizeCheck != null) clearTimeout(resizeCheck)
		if (pollTimer != null) clearInterval(pollTimer)
	}
}
