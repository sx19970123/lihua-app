import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import type { RippleWave } from '@/utils/mio/components/ripple'
import { MIO_HOVER_STAY_MS } from '@/utils/mio/tokens'
import type { CalendarColors } from './colors'

// 安卓会对绑定的样式调用 Object.keys，空闲时也要传对象。所有格子共用这一份。
const idleStyle = {}

/** 单触点反馈。顶部文字和图标按压时淡化，网格和时间按钮在色块内绘制反馈。 */
export function useCalendarPress(colors: () => CalendarColors) {
	const press = usePressFeedback({ type: 'surface', waves: true })
	const { layerId, suppressed: pressSuppressed, move: movePress, cancelTouch: cancelPress } = press
	const active = ref('')
	const header = ref('')
	const color = ref('')
	const lingering = ref(false)
	// #ifdef APP-ANDROID
	const resetting = ref('')
	// #endif
	let timer: ReturnType<typeof setTimeout> | null = null

	function clearHover() {
		if (timer != null) clearTimeout(timer)
		timer = null
		lingering.value = false
		active.value = ''
		header.value = ''
	}
	onBeforeUnmount(clearHover)

	// 触摸滚动后的合成点击仍要拦截，下一次独立鼠标或笔按下则恢复点击。
	function pointerDown(event: PointerEvent) {
		// #ifdef WEB
		if (!pressSuppressed.value || event.button !== 0 || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return
		clearHover()
		pressSuppressed.value = false
		// #endif
	}

	// 不传涟漪目标，各端共用移动取消和松手保留逻辑。
	function startHeaderPress(event: UniTouchEvent, key: string) {
		if (!press.start(event, false)) return
		clearHover()
		header.value = key
	}

	function headerPressClass(key: string) {
		return header.value === key && !pressSuppressed.value ? 'mio-calendar-header-pressed' : ''
	}

	function startPress(event: UniTouchEvent, key: string, selected = false) {
		const palette = colors()
		if (!press.start(event, key, selected ? palette.accent : undefined)) return
		clearHover()
		active.value = key
		color.value = selected ? palette.solid : palette.accent
	}

	function pressCell(event: UniTouchEvent, entry: { value: string, cell: { selected: boolean, disabled: boolean } } | null) {
		if (entry && !entry.cell.disabled) startPress(event, entry.value, entry.cell.selected)
	}

	// 以实际选值判断撤销，避免把再次点起点形成同日范围误判为取消。
	function clearDeselectedPress(previous: string[], next: string[]) {
		const key = active.value
		if (!key || !previous.includes(key) || next.includes(key)) return
		clearHover()
		// #ifdef APP-ANDROID
		// 松手后 RippleDrawable 仍在淡出。只重建该格的反馈层，日期和插槽保持原位。
		press.clearWaves?.(layerId(key))
		resetting.value = key
		nextTick(() => {
			if (resetting.value === key) resetting.value = ''
		})
		// #endif
	}

	function endPress(event: UniTouchEvent) {
		const held = press.pressed.value
		press.end(event)
		if (!held || press.pressed.value || pressSuppressed.value) return
		lingering.value = true
		timer = setTimeout(clearHover, MIO_HOVER_STAY_MS)
	}

	// 滑动时立刻隐藏当前原生涟漪，正常松手保留系统淡出。
	const feedbackKey = computed(() => pressSuppressed.value || press.pressed.value || lingering.value ? active.value : '')
	const feedbackStyle = computed(() => pressSuppressed.value
		? { opacity: 0 } : { opacity: 0.16, backgroundColor: color.value })

	function layerStyle(key: string) {
		return feedbackKey.value === key ? feedbackStyle.value : idleStyle
	}

	// 安卓按下时需要现成的绘制节点。其他端只给正在按压的格子加底色。
	function hasLayer(key: string) {
		// #ifdef APP-ANDROID
		return resetting.value !== key
		// #endif
		// #ifndef APP-ANDROID
		return feedbackKey.value === key && !pressSuppressed.value
		// #endif
	}

	// 原生层不可用时按触区分组，连续点击不会将上一格的波纹搬到新格。
	const waveGroups = computed(() => {
		const groups: Record<string, RippleWave[]> = {}
		// #ifdef APP-ANDROID
		for (const wave of press.waves?.value ?? []) {
			const id = wave.layerId
			if (!id) continue
			if (!groups[id]) groups[id] = []
			groups[id].push(wave)
		}
		// #endif
		return groups
	})
	return {
		startHeaderPress, headerPressClass, startPress, pressCell, clearDeselectedPress, movePress, endPress, cancelPress, pressSuppressed,
		pointerDown, layerId, hasLayer, layerStyle, waveGroups
	}
}
