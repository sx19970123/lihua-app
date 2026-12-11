import { onUnmounted, ref } from 'vue'

export type RippleWave = { id: number, style: string, color: string, fadeMs: number }

/**
 * 原生波纹不可用时，由 usePressFeedback 驱动的 Android 波纹回退。
 * 松手后各波纹独立淡出，取消只移除当前按压的波纹。
 */
export function useRipple() {
	const waves = ref<RippleWave[]>([])
	const timers = new Map<number, ReturnType<typeof setTimeout>>()
	let nextId = 0
	let activeId: number | null = null
	let pressedAt = 0

	function remove(id: number) {
		const timer = timers.get(id)
		if (timer != null) clearTimeout(timer)
		timers.delete(id)
		const index = waves.value.findIndex(wave => wave.id === id)
		if (index >= 0) waves.value.splice(index, 1)
		if (activeId === id) activeId = null
	}

	function start(touch: UniTouch, element: UniElement | null, color: string, centered: boolean = false): boolean {
		// #ifdef APP-ANDROID
		const rect = element?.getBoundingClientRect()
		if (rect == null || rect.width <= 0 || rect.height <= 0) return false
		const x = centered ? rect.width / 2 : Math.max(0, Math.min(rect.width, touch.clientX - rect.left))
		const y = centered ? rect.height / 2 : Math.max(0, Math.min(rect.height, touch.clientY - rect.top))
		const dx = Math.max(x, rect.width - x)
		const dy = Math.max(y, rect.height - y)
		const radius = Math.ceil(Math.sqrt(dx * dx + dy * dy))
		const diameter = radius * 2
		const id = ++nextId
		const style = `left:${x - radius}px;top:${y - radius}px;width:${diameter}px;height:${diameter}px`
		cancel()
		waves.value.push({ id, style, color, fadeMs: 0 })
		activeId = id
		pressedAt = Date.now()
		return true
		// #endif
		// #ifndef APP-ANDROID
		return false
		// #endif
	}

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

	function cancel() {
		if (activeId != null) remove(activeId)
	}

	function clearWaves() {
		timers.forEach(timer => clearTimeout(timer))
		timers.clear()
		activeId = null
		waves.value = []
	}

	onUnmounted(clearWaves)

	return { waves, start, end, cancel }
}
