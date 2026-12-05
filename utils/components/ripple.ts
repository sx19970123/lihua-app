import { onUnmounted, ref } from 'vue'

export type RippleWave = { id: number, style: string, color: string, fadeMs: number }

/**
 * Android 涟漪。接入时给原触区加节点 ref 和 position: relative，
 * 在它内部、内容层下方放 <app-ripple :waves="rippleWaves" />。
 * 在 setup 中取 const rippleWaves = ripple.waves，供模板自动解包。
 *
 * 复用原来的触摸回调：允许反馈且是单指时调用 start(touch, element, color)。
 * start 返回 false 时可沿用普通按压反馈。滑动、多指或 touchcancel 调 cancel()，
 * 按住时涟漪扩散后保留颜色，正常松手调 end() 开始淡出。
 * 已松手的涟漪独立播放，后续点击或取消不会提前清理它。
 * 点击、禁用判断和滚动阈值仍由宿主处理。第四个参数传 true 可从绘制区中央扩散。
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
