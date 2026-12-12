import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import type { RippleWave } from '@/utils/mio/components/ripple'
import { MIO_HOVER_STAY_MS, MIO_RADIUS_MD } from '@/utils/mio/tokens'
import type { CalendarColors } from './calendar-colors'

// 安卓会对绑定的样式调用 Object.keys，空闲时也要传对象。所有格子共用这一份。
const idleStyle = {}

/** 单触点反馈。顶部文字和图标按压时淡化，网格和时间按钮在色块内绘制反馈。 */
export function useCalendarPress(colors: () => CalendarColors, rounded: () => boolean = () => true) {
	const press = usePressFeedback({
		singleTouch: true,
		// #ifdef APP-ANDROID
		waveElement: target => target.id ? uni.getElementById(target.id) : null
		// #endif
	})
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

	// 不传涟漪目标，各端共用移动取消和松手保留逻辑。
	function startHeaderPress(event: UniTouchEvent, key: string) {
		if (!press.start(event)) return
		clearHover()
		header.value = key
	}

	function headerPressClass(key: string) {
		return header.value === key && !pressSuppressed.value ? 'mio-calendar-header-pressed' : ''
	}

	function startPress(event: UniTouchEvent, key: string, selected = false, capsule = false) {
		const palette = colors()
		// 实底上用同一色板的前景色，避免主色涟漪与选中底色融为一体。
		const ink = selected ? palette.solid : palette.accent
		if (!press.start(event, () => ({
			id: layerId(key), color: ink, radius: capsule ? -1 : MIO_RADIUS_MD, opacity: 0.56
		}))) return
		clearHover()
		active.value = key
		color.value = ink
	}

	function pressCell(event: UniTouchEvent, entry: { value: string, cell: { selected: boolean, disabled: boolean } } | null) {
		if (entry && !entry.cell.disabled) startPress(event, entry.value, entry.cell.selected, !rounded())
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

	// Lite 或原生层不可用时按触区分组，连续点击不会将上一格的波纹搬到新格。
	const waveGroups = computed(() => {
		const groups: Record<string, RippleWave[]> = {}
		for (const wave of press.waves.value) {
			const id = wave.layerId
			if (!id) continue
			if (!groups[id]) groups[id] = []
			groups[id].push(wave)
		}
		return groups
	})
	return {
		startHeaderPress, headerPressClass, startPress, pressCell, clearDeselectedPress, movePress, endPress, cancelPress, pressSuppressed,
		layerId, hasLayer, layerStyle, waveGroups
	}
}
