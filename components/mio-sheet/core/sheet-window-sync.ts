import { nextTick, watch } from 'vue'
import { onPageShow } from '@dcloudio/uni-app'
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
	// 同一轮只量一次。有待复核的尺寸变化时，先处理宽度和方向。
	const scheduleResize = () => {
		if (resizeTimer != null) return
		resizeTimer = setTimeout(() => {
			resizeTimer = null
			onWindowResize(resizeCheck == null && heightCounts())
		}, 0)
	}
	// 连续调整窗口时只在最后复核一次，给键盘高度事件留出时间。
	const deferHeightCheck = () => {
		if (resizeCheck != null) clearTimeout(resizeCheck)
		resizeCheck = setTimeout(() => {
			resizeCheck = null
			onWindowResize(heightCounts())
		}, 150)
	}
	const onResizeSignal = () => {
		if (!needsWindow()) return
		deferHeightCheck()
		scheduleResize()
	}
	watch(ctx.formFactor.events, onResizeSignal)
	watch(ctx.shown, (shown) => {
		if (shown) onResizeSignal()
	})
	// 键盘弹出期间可能调整过浮窗，收起后补量一次。
	watch(ctx.formFactor.keyboardH, (height) => {
		if (height === 0 && ctx.shown.value && heightCounts()) deferHeightCheck()
	})
	// 首次打开由面板自己量窗。返回页面时补查后台期间错过的变化。
	onPageShow(() => {
		if (ctx.win.value != null && needsWindow()) scheduleResize()
	})

	// 卸载时取消所有已排期的量测。
	return () => {
		disposed = true
		if (resizeTimer != null) clearTimeout(resizeTimer)
		if (resizeCheck != null) clearTimeout(resizeCheck)
	}
}
