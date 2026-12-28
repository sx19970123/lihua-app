import { nextTick, watch } from 'vue'
import { onPageShow } from '@dcloudio/uni-app'
import { isWideWindow } from '@/utils/mio/form-factor'
import type { SheetContext } from '../sheet-context'

// 第 3 级适配。宽窗优先使用页面实高，手机上避开输入法的临时尺寸变化。
export function watchSheetWindow(ctx : SheetContext) {
	let disposed = false
	let keyboardMoving = false
	const wideScreen = () => isWideWindow(ctx.formFactor.screenWidth.value, ctx.formFactor.screenHeight.value)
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
	const heightCounts = () => !keyboardMoving && ctx.formFactor.keyboardH.value <= 0 && wideScreen()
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
	const cancelHeightCheck = () => {
		if (resizeCheck != null) clearTimeout(resizeCheck)
		resizeCheck = null
	}
	// 普通拖窗和旧基座继续延迟复核。动画缺少结束事件时也会恢复。
	const deferHeightCheck = (delay = 150) => {
		cancelHeightCheck()
		resizeCheck = setTimeout(() => {
			resizeCheck = null
			keyboardMoving = false
			onWindowResize(heightCounts())
		}, delay)
	}
	const onResizeSignal = () => {
		if (!needsWindow()) return
		if (keyboardMoving) {
			// 键盘已由系统避让。只有转屏或宽度变化才需要中途重新量窗。
			const ff = ctx.formFactor
			const win = ctx.win.value
			if (win && ff.eventSize?.width === win.width && ff.orientation.value === win.orientation) {
				ctx.keyboardResizeEvent = ff.events.value
				return
			}
		} else if (wideScreen()) deferHeightCheck()
		scheduleResize()
	}
	// #ifdef APP
	// 5.41 Android 高度通知可能早于 start，iOS 可能晚于 end。仅宽屏可见面板需要跟踪这段时间。
	const stopKeyboard = watch(() => ctx.shown.value && wideScreen(), (enabled, _, cleanup) => {
		if (!enabled || typeof uni.onKeyboardAnimationChange !== 'function' ||
			typeof uni.offKeyboardAnimationChange !== 'function') return
		let current = true
		const animation = (event : { state : string, height : number }) => {
			if (!current || disposed || event.state === 'running') return
			if (event.state === 'start') {
				keyboardMoving = true
				deferHeightCheck(800)
			} else if (event.state === 'end' && Number.isFinite(event.height)) {
				keyboardMoving = false
				cancelHeightCheck()
				if (event.height <= 0) scheduleResize()
			}
		}
		cleanup(() => {
			current = false
			keyboardMoving = false
			cancelHeightCheck()
			try { uni.offKeyboardAnimationChange(animation) } catch { /* 窗口已释放 */ }
		})
		try { uni.onKeyboardAnimationChange(animation) } catch { /* 旧基座仅提供高度通知 */ }
	}, { immediate: true })
	// #endif
	watch(ctx.formFactor.events, onResizeSignal)
	watch(ctx.shown, (shown) => {
		if (shown) onResizeSignal()
	})
	// 键盘弹出期间可能调整过浮窗，收起后补量一次。
	watch(ctx.formFactor.keyboardH, (height) => {
		if (height === 0 && ctx.shown.value && resizeTimer == null && heightCounts()) deferHeightCheck()
	})
	// 首次打开由面板自己量窗。返回页面时补查后台期间错过的变化。
	onPageShow(() => {
		if (ctx.win.value != null && needsWindow()) scheduleResize()
	})

	// 卸载时取消所有已排期的量测。
	return () => {
		disposed = true
		// #ifdef APP
		stopKeyboard()
		// #endif
		if (resizeTimer != null) clearTimeout(resizeTimer)
		cancelHeightCheck()
	}
}
