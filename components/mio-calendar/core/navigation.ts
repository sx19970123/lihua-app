import { computed, ref, watch } from 'vue'
import { isCalendarDate, monthIndex, monthLabel } from '@/utils/mio/date'
import type { MioCalendarPrecision, MioCalendarProps } from '../types'

type NavigationProps = MioCalendarProps & { precision: MioCalendarPrecision }
type Limits = { min: string, max: string }

/** 按精度把月序号投影到月页、年页或二十年页。 */
function pageOf(month: number, precision: MioCalendarPrecision) {
	if (precision === 'day') return month
	return Math.floor(month / (precision === 'month' ? 12 : 240))
}

/** 根据当前浏览范围收窄可翻页的区间。 */
function pageSpan(index: number, min: number, max: number, unit: MioCalendarPrecision) {
	return { index: pageOf(index, unit), min: pageOf(min, unit), max: pageOf(max, unit) }
}

/** 年、月、日均可用来定位到某一页。 */
function validPosition(value: string) {
	return isCalendarDate(value, 'month') || isCalendarDate(value) || isCalendarDate(value, 'year')
}

/** 浏览位置和二级面板的暂选年份分开，翻页不会提交日期。 */
export function useCalendarNavigation(props: NavigationProps, limits: () => Limits, initial: string, update: (month: string) => void,
	panelActive: () => boolean) {
	const first = computed(() => monthIndex(limits().min))
	const last = computed(() => Math.max(first.value, monthIndex(limits().max) + (props.precision === 'year' ? 11 : 0)))
	/** 跳到边界年份时，将月份吸附到可选区间。 */
	function clamp(index: number) {
		return Math.max(first.value, Math.min(last.value, index))
	}
	const local = ref(monthIndex(initial))
	const position = computed(() => clamp(props.visibleMonth && isCalendarDate(props.visibleMonth, 'month')
		? monthIndex(props.visibleMonth) : local.value))
	const visible = computed(() => monthLabel(position.value))
	const main = computed(() => pageSpan(position.value, first.value, last.value, props.precision))
	const expanded = ref(false)
	const year = ref(Math.floor(position.value / 12))
	const block = ref(Math.floor(year.value / 20))
	const years = computed(() => pageSpan(block.value * 240, first.value, last.value, 'year'))
	const current = computed(() => expanded.value ? years.value : main.value)
	const title = computed(() => {
		if (props.precision === 'year') {
			const start = main.value.index * 20
			return Math.max(1, start) + ' – ' + (start + 19) + '年'
		}
		// 翻动年份列表不改变标题，点选年份后先预览，选月时再定位。
		const prefix = (expanded.value ? year.value : Math.floor(position.value / 12)) + '年'
		return props.precision === 'month' ? prefix : prefix + (position.value % 12 + 1) + '月'
	})

	/** 定位、精度改变或打开自定义面板时，收起年月选择。 */
	watch([first, last, () => props.visibleMonth, () => props.precision, panelActive], () => {
		local.value = position.value
		expanded.value = false
	}, { immediate: true })

	/** 仅对用户主动翻页或定位发送浏览事件。 */
	function showMonth(index: number) {
		const next = clamp(index)
		if (next === position.value) return
		local.value = next
		update(monthLabel(next))
	}

	/** 业务可从页脚定位到起止日期。 */
	function locate(value: string) {
		if (!validPosition(value)) return
		expanded.value = false
		showMonth(monthIndex(value))
	}

	/** 重新进入时从当前月份开始，不沿用未确认的年份。 */
	function toggle() {
		if (panelActive() || props.precision === 'year') return
		if (!expanded.value) {
			year.value = Math.floor(position.value / 12)
			block.value = Math.floor(year.value / 20)
		}
		expanded.value = !expanded.value
	}

	/** 翻动主页时保留原先的月或年在页内的相对位置。 */
	function turnMain(index: number) {
		if (panelActive() || expanded.value || index < main.value.min || index > main.value.max || !Number.isInteger(index)) return
		const stride = props.precision === 'day' ? 1 : props.precision === 'month' ? 12 : 240
		showMonth(position.value + (index - main.value.index) * stride)
	}

	/** 翻动年份层仅更新可见的二十年区间。 */
	function turnYears(index: number) {
		if (expanded.value && Number.isInteger(index) && index >= years.value.min && index <= years.value.max) block.value = index
	}

	/** 标题箭头与手势共用翻页逻辑。 */
	function turn(delta: number) {
		if (expanded.value) turnYears(block.value + delta)
		else turnMain(main.value.index + delta)
	}

	/** 选月模式下年份直接定位，选日模式下保留年份等用户选择月份。 */
	function chooseYear(value: string) {
		const next = Number(value)
		if (!expanded.value || !isCalendarDate(value, 'year') || Math.floor(next / 20) !== block.value) return
		if (next * 12 > last.value || next * 12 + 11 < first.value) return
		year.value = next
		if (props.precision === 'month') {
			expanded.value = false
			showMonth(next * 12 + position.value % 12)
		}
	}

	/** 仅接受当前年份块中已选年份的有效月份。 */
	function chooseMonth(value: string) {
		if (!expanded.value || props.precision !== 'day' || !isCalendarDate(value, 'month')) return
		const index = monthIndex(value)
		if (Math.floor(index / 12) !== year.value || Math.floor(index / 240) !== block.value) return
		if (index >= first.value && index <= last.value) locate(value)
	}

	/** 外部替换选值时跟随定位，当前页已含任一端点时保留浏览位置。 */
	function syncSelection(values: string[]) {
		if (props.visibleMonth || !values.length) return
		if (values.some(value => pageOf(monthIndex(value), props.precision) === main.value.index)) return
		local.value = clamp(monthIndex(values[0]))
		expanded.value = false
	}

	return { syncSelection, visible, main, years, current, title, year, expanded, locate, toggle, turnMain, turnYears, turn, chooseYear, chooseMonth }
}
