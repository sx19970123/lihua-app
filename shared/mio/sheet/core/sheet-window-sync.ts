import { nextTick, watch } from 'vue'
import { isWideWindow } from '@/utils/mio/form-factor'
import type { SheetContext } from '../sheet-context'

// 第 3 级适配。宽窗优先使用页面实高，手机上避开输入法的临时尺寸变化。
export function watchSheetWindow(ctx : SheetContext) {
	let disposed = false
	let keyboardMoving = false
	const wideScreen = () => isWideWindow(ctx.formFactor.screenWidth.value, ctx.formFactor.screenHeight.value)
	// 收起的浮动面板仍在页面上，需要同步窗口尺寸。
	const needsWindow = () => ctx.shown.value && !ctx.pageHidden.value
	// 几何改变后对齐当前开合目标。
	const onWindowResize = (includeHeight : boolean, resumed : boolean = false) => {
		if (disposed || !needsWindow()) return
		const previousTop = ctx.panelTop.value
		const changed = ctx.layout.syncToWindow(includeHeight)
		if (changed) ctx.motion.realign(previousTop)
		// 离页期间头部或正文可能变化，首次打开的量测也可能尚未完成。
		if (!changed && !resumed) return
		nextTick(() => {
			if (disposed || !needsWindow()) return
			ctx.content.fitLayout(true)
			if (resumed && ctx.phase === 'open') ctx.gesture.scroll.measure()
		})
	}
	// 宽屏且未显示键盘时，单独的高度变化也会影响卡片居中。
	const heightCounts = () => !keyboardMoving && ctx.formFactor.keyboardH.value <= 0 && wideScreen()
	let resizeTimer : number | null = null
	let resizeCheck : number | null = null
	// 同一轮只量一次。有待复核的尺寸变化时，先处理宽度和方向。
	const scheduleResize = (resumed : boolean = false) => {
		if (resizeTimer != null) return
		resizeTimer = setTimeout(() => {
			resizeTimer = null
			onWindowResize(resizeCheck == null && heightCounts(), resumed)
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
	// 新基座可订阅键盘动画，缺少接口时仅使用窗口高度通知。
	type KeyboardListener = (event : { state : string, height : number }) => void
	const keyboard = uni as typeof uni & {
		onKeyboardAnimationChange ?: (listener : KeyboardListener) => void
		offKeyboardAnimationChange ?: (listener : KeyboardListener) => void
	}
	// 只在宽屏面板可见期间跟踪键盘动画。
	const stopKeyboard = watch(() => needsWindow() && wideScreen(), (enabled, _, cleanup) => {
		if (!enabled || typeof keyboard.onKeyboardAnimationChange !== 'function' ||
			typeof keyboard.offKeyboardAnimationChange !== 'function') return
		let current = true
		const animation : KeyboardListener = event => {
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
			try { keyboard.offKeyboardAnimationChange?.(animation) } catch { /* 窗口已释放 */ }
		})
		try { keyboard.onKeyboardAnimationChange(animation) } catch { /* 旧基座仅提供高度通知 */ }
	}, { immediate: true })
	// #endif
	watch(ctx.formFactor.events, onResizeSignal)
	// 键盘弹出期间可能调整过浮窗，收起后补量一次。
	watch(ctx.formFactor.keyboardH, (height) => {
		if (height === 0 && needsWindow() && resizeTimer == null && heightCounts()) deferHeightCheck()
	})
	const cancelResize = () => {
		if (resizeTimer != null) clearTimeout(resizeTimer)
		resizeTimer = null
		cancelHeightCheck()
		keyboardMoving = false
	}
	// 首次打开由面板自己量窗。返回页面时补查后台期间错过的变化。
	watch([ctx.shown, ctx.pageHidden], ([shown, hidden], [, wasHidden]) => {
		if (!shown || hidden) cancelResize()
		else if (wasHidden && ctx.win.value != null) scheduleResize(true)
	}, { flush: 'sync' })

	// 卸载时取消所有已排期的量测。
	return () => {
		disposed = true
		// #ifdef APP
		stopKeyboard()
		// #endif
		cancelResize()
	}
}
