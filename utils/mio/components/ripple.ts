import { onUnmounted, ref } from 'vue'
// @mio:standard
// #ifdef APP-ANDROID
import { pressDrawableRipple, releaseDrawableRipple, expandRipple, fadeRipple } from '@/uni_modules/mio-native-ripple'
// #endif
// @mio:end

export type RippleTarget = {
	element?: UniElement | null
	id?: string
	color: string
	radius: number
	opacity?: number
}

// @mio:standard
// #ifdef APP-ANDROID
// 返回实际启动涟漪的图层。按下时节点可能正在更新或已经移除。
export function pressNativeRipple(target: RippleTarget, touch: UniTouch): UniElement | null {
	const color = target.color
	const tint = /^#[0-9a-f]{3}$/i.test(color)
		? '#' + color.charAt(1).repeat(2) + color.charAt(2).repeat(2) + color.charAt(3).repeat(2)
		: color
	if (!/^#[0-9a-f]{6}$/i.test(tint)) return null
	try {
		const layer = target.element ?? (target.id != null ? uni.getElementById(target.id) : null)
		if (layer == null) return null
		return pressDrawableRipple(layer, touch.clientX, touch.clientY, tint, target.radius, false, target.opacity ?? 1)
			? layer : null
	} catch {
		return null
	}
}

// 释放按下态，节点被销毁时不再持有对应的原生视图。
export function releaseNativeRipple(layer: UniElement) {
	try {
		releaseDrawableRipple(layer)
	} catch {
		// 列表行可能先于触摸结束被卸载。
	}
}

// 宿主尚未挂载时回落到 CSS 扩散动画。
export function expandNativeWave(element: UniElement, solid: boolean): boolean {
	try {
		return expandRipple(element, solid)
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
// #endif
// @mio:end

export type RippleWave = { id: number, layerId?: string, style: string, color: string, fadeMs: number }

/**
 * 由 usePressFeedback 驱动的 Android 波纹绘制层。
 * 松手后各波纹独立淡出，取消只移除当前按压的波纹。
 */
export function useRipple() {
	const waves = ref<RippleWave[]>([])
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

	// 在触点处创建能覆盖宿主四角的圆。
	function start(touch: UniTouch, element: UniElement | null, color: string, centered: boolean = false, layerId?: string): boolean {
		// #ifdef APP-ANDROID
		if (element == null) return false
		let rect: ReturnType<UniElement['getBoundingClientRect']> | null
		try {
			rect = element.getBoundingClientRect()
		} catch {
			return false
		}
		if (rect == null || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)
			|| rect.width <= 0 || rect.height <= 0) return false
		if (!centered && (!Number.isFinite(rect.left) || !Number.isFinite(rect.top)
			|| !Number.isFinite(touch.clientX) || !Number.isFinite(touch.clientY))) return false
		const x = centered ? rect.width / 2 : Math.max(0, Math.min(rect.width, touch.clientX - rect.left))
		const y = centered ? rect.height / 2 : Math.max(0, Math.min(rect.height, touch.clientY - rect.top))
		const dx = Math.max(x, rect.width - x)
		const dy = Math.max(y, rect.height - y)
		const radius = Math.ceil(Math.sqrt(dx * dx + dy * dy))
		const diameter = radius * 2
		if (!Number.isFinite(diameter)) return false
		const id = ++nextId
		const style = `left:${x - radius}px;top:${y - radius}px;width:${diameter}px;height:${diameter}px`
		cancel()
		waves.value.push({ id, layerId, style, color, fadeMs: 0 })
		activeId = id
		pressedAt = Date.now()
		return true
		// #endif
		// #ifndef APP-ANDROID
		return false
		// #endif
	}

	// 让刚松手的波纹独立淡出。
	function end() {
		const id = activeId
		if (id == null) return
		activeId = null
		const wave = waves.value.find(item => item.id === id)
		if (wave == null) return
		// 轻点沿用约 420ms 的整体节奏，长按松手后至少有 180ms 淡出。
		wave.fadeMs = Math.max(180, 420 - (Date.now() - pressedAt))
		timers.set(id, setTimeout(() => remove(id), wave.fadeMs + 30))
	}

	// 取消当前波纹，保留已松手的波纹。
	function cancel() {
		if (activeId != null) remove(activeId)
	}

	// 只回收指定触区的波纹，包括已经松手、仍在淡出的波纹。
	function clearLayer(layerId: string) {
		for (let i = waves.value.length - 1; i >= 0; i--) {
			const wave = waves.value[i]
			if (wave.layerId === layerId) remove(wave.id)
		}
	}

	// 组件卸载时停止全部波纹。
	function clearWaves() {
		timers.forEach(timer => clearTimeout(timer))
		timers.clear()
		activeId = null
		waves.value = []
	}

	onUnmounted(clearWaves)

	return { waves, start, end, cancel, clearLayer }
}
