import { computed, ref, watch, type ComputedRef } from 'vue'
import { normalizeTime } from '@/utils/mio/time'
import type { MioDatetimePickerProps } from '../types'
import { timeWindow, type DatetimeBounds } from './value'

/** 管理一次时间编辑，日历定位和模型提交交给组合组件。 */
export function useDatetimeClock(props: MioDatetimePickerProps, bounds: ComputedRef<DatetimeBounds>,
	selected: ComputedRef<string[]>, focusDate: (date: string) => void, commit: (values: string[]) => void) {
	// 两端共用草稿，收起时间面板时一起提交。
	const draft = ref<string[]>([])
	const active = ref(0)
	const editing = ref(false)
	const revision = ref(0)
	const clock = computed(() => {
		const values = draft.value
		const i = active.value
		const value = values[i] ?? ''
		const limits = timeWindow(value.slice(0, 10), bounds.value, values[i - 1], values[i + 1])
		return { ...limits, id: revision.value, value: value.slice(11) }
	})

	/** 再点高亮时间和点留白共用保存逻辑，避免重复提交。 */
	function saveClock() {
		if (!editing.value) return
		editing.value = false
		commit(draft.value)
	}

	/** 切换端点时保留草稿，再点当前时间保存并收起。 */
	function toggleClock(index: number) {
		if (!bounds.value.time || !selected.value[index]) return
		if (editing.value && index === active.value) return saveClock()
		if (!editing.value) draft.value = selected.value.slice()
		// 跨月切换端点时，保留的年月标题跟随正在编辑的日期。
		focusDate(draft.value[index].slice(0, 10))
		revision.value++
		active.value = index
		editing.value = true
	}

	/** 拒绝已关闭面板或不在当前时间窗口内的滚轮事件。 */
	function editTime(id: number, value: string) {
		const time = bounds.value.time
		if (!editing.value || id !== revision.value || !time || value !== normalizeTime(value, time)) return
		if (value < clock.value.min || value > clock.value.max) return
		draft.value[active.value] = draft.value[active.value].slice(0, 10) + ' ' + value
	}

	/** 淡出结束后移除滚轮，避免隐藏的插槽继续持有选项。 */
	function releaseClock() {
		if (!editing.value) draft.value = []
	}

	// 禁用列表可被原地修改，同一轮内的滚轮回调也不能再提交失效的草稿。
	watch([() => props.mode, () => props.precision, () => props.min, () => props.max,
		() => selected.value.join(',')], () => {
		editing.value = false
		if (!bounds.value.time) releaseClock()
	}, { flush: 'sync' })

	return { draft, active, editing, clock, toggleClock, editTime, saveClock, releaseClock }
}
