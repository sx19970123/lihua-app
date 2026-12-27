import type { Ref } from 'vue'
// #ifdef APP-ANDROID
import { pressDrawableRipple, releaseDrawableRipple, expandRipple, fadeRipple } from '@/uni_modules/mio-native-ripple'
import { rippleArgb, type resolveRippleColor } from './color'
// #endif

export type RippleWave = { id: number, layerId?: string, style: string, color: string, fadeMs: number, opacity?: number }

// #ifdef APP-ANDROID
type RippleInk = ReturnType<typeof resolveRippleColor>

// 按键查找仅发生在按下时，列表更新可能先于触摸事件卸载该行。
export function findRippleLayer(id: string): UniElement | null {
	try {
		return uni.getElementById(id)
	} catch {
		return null
	}
}

// 仅原生层成功接管后才跳过组件自己的按压态。
export function pressNativeRipple(layer: UniElement, touch: UniTouch, ink: RippleInk): boolean {
	try {
		return pressDrawableRipple(layer, touch.clientX, touch.clientY, rippleArgb(ink))
	} catch {
		return false
	}
}

// 视图已经卸载时无需再处理。
export function releaseNativeRipple(layer: UniElement, cancelled: boolean) {
	try {
		releaseDrawableRipple(layer, cancelled)
	} catch {
		// 页面或列表行可能先于触摸结束被卸载。
	}
}

// 宿主尚未挂载时回落到 CSS 扩散动画。
export function expandNativeWave(element: UniElement): boolean {
	try {
		return expandRipple(element)
	} catch {
		return false
	}
}

// 原生层不可用时交给同一波纹的 CSS 淡出动画。
export function fadeNativeWave(element: UniElement, duration: number): boolean {
	try {
		return fadeRipple(element, duration)
	} catch {
		return false
	}
}

/** 仅在首次需要自绘时创建。多个触区可以同时淡出，由 usePressFeedback 在卸载时统一清理。 */
export function createRippleWaves(waves: Ref<RippleWave[]>) {
	const timers = new Map<number, ReturnType<typeof setTimeout>>()
	let nextId = 0
	let activeId: number | null = null
	let pressedAt = 0

	// 回收指定波纹和对应的清理定时器。
	function remove(id: number) {
		const timer = timers.get(id)
		if (timer != null) clearTimeout(timer)
		timers.delete(id)
		const index = waves.value.findIndex(wave => wave.id === id)
		if (index >= 0) waves.value.splice(index, 1)
		if (activeId === id) activeId = null
	}

	// 只移除当前触点，已松手的波纹继续淡出。
	function cancel() {
		if (activeId != null) remove(activeId)
	}

	// 在触点处创建能覆盖宿主四角的圆。使用原生路径同一个测量节点和色值。
	function start(touch: UniTouch, element: UniElement, ink: RippleInk, layerId?: string): boolean {
		let rect: ReturnType<UniElement['getBoundingClientRect']> | null
		try {
			rect = element.getBoundingClientRect()
		} catch {
			return false
		}
		if (rect == null || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)
			|| !Number.isFinite(rect.left) || !Number.isFinite(rect.top)
			|| !Number.isFinite(touch.clientX) || !Number.isFinite(touch.clientY)
			|| rect.width <= 0 || rect.height <= 0) return false
		const x = Math.max(0, Math.min(rect.width, touch.clientX - rect.left))
		const y = Math.max(0, Math.min(rect.height, touch.clientY - rect.top))
		const dx = Math.max(x, rect.width - x)
		const dy = Math.max(y, rect.height - y)
		const radius = Math.ceil(Math.sqrt(dx * dx + dy * dy))
		const diameter = radius * 2
		if (!Number.isFinite(diameter)) return false
		const id = ++nextId
		const style = `left:${x - radius}px;top:${y - radius}px;width:${diameter}px;height:${diameter}px`
		cancel()
		waves.value.push({ id, layerId, style, ...ink, fadeMs: 0 })
		activeId = id
		pressedAt = Date.now()
		return true
	}

	// 轻点沿用约 420ms 的整体节奏，长按松手后至少有 180ms 淡出。
	function end() {
		const id = activeId
		if (id == null) return
		activeId = null
		const wave = waves.value.find(item => item.id === id)
		if (wave == null) return
		wave.fadeMs = Math.max(180, 420 - (Date.now() - pressedAt))
		timers.set(id, setTimeout(() => remove(id), wave.fadeMs + 30))
	}

	// 切换触区只清理对应波纹，禁用或卸载时清理全部。
	function clear(layerId?: string) {
		for (let i = waves.value.length - 1; i >= 0; i--) {
			const wave = waves.value[i]
			if (layerId == null || wave.layerId === layerId) remove(wave.id)
		}
	}

	return { start, end, cancel, clear }
}
// #endif
