import { calendarBounds, dayNumber, isCalendarDate, monthIndex } from '@/utils/mio/date'
import { clampTime, normalizeTime } from '@/utils/mio/time'
import type { MioCalendarPrecision } from '@/components/mio-calendar/types'
import type { MioDatetimePrecision, MioDatetimeValue } from '../types'

/** 日历约束到日期，边界那一天的时间交给滚轮约束。 */
export function datetimeBounds(precision: MioDatetimePrecision, min?: string, max?: string, disabledDates?: string[]) {
	const time = precision === 'hour' || precision === 'minute' || precision === 'second' ? precision : null
	const date: MioCalendarPrecision = precision === 'year' || precision === 'month' ? precision : 'day'
	const [startDate, startTime] = typeof min === 'string' ? min.split(' ') : []
	const [endDate, endTime] = typeof max === 'string' ? max.split(' ') : []
	const bounds = calendarBounds(startDate, endDate, date)
	const first = time ? normalizeTime(undefined, time) : ''
	const last = time ? normalizeTime(undefined, time, true) : ''
	const lower = time && bounds.min === startDate ? normalizeTime(startTime, time) : first
	const upper = time && bounds.max === endDate ? normalizeTime(endTime, time, true) : last
	// 网格、外部选值和快捷预设共用同一份禁用规则，首尾同日且无可选时段时禁用整天。
	const disabled = new Set(disabledDates)
	if (bounds.min === bounds.max && lower > upper) disabled.add(bounds.min)
	return { ...bounds, date, time, first, last, lower, upper, disabled }
}

export type DatetimeBounds = ReturnType<typeof datetimeBounds>

/** 同一天的两端相互限制，其余日期只受业务上下界限制。 */
export function timeWindow(date: string, bounds: DatetimeBounds, previous?: string, next?: string) {
	const min = date === bounds.min ? bounds.lower : bounds.first
	const max = date === bounds.max ? bounds.upper : bounds.last
	return {
		min: previous?.slice(0, 10) === date ? previous.slice(11) : min,
		max: next?.slice(0, 10) === date ? next.slice(11) : max
	}
}

/** 按端点补齐起止时间，并约束到当天可选时段。 */
export function combineDate(date: string, bounds: DatetimeBounds, end: boolean, preferred?: string) {
	if (!bounds.time) return date
	const limit = timeWindow(date, bounds)
	const time = preferred ?? (end ? bounds.last : bounds.first)
	return date + ' ' + clampTime(time, limit.min, limit.max)
}

/** 只接收符合当前精度和范围的值，外部数据校验不回写。 */
export function readSelection(model: MioDatetimeValue, range: boolean, bounds: DatetimeBounds) {
	const values = Array.isArray(model) ? model : [model]
	const selected: string[] = []
	for (const value of values.slice(0, range ? 2 : 1)) {
		if (typeof value !== 'string') break
		const date = value.slice(0, 10)
		if (!isCalendarDate(date, bounds.date) || date < bounds.min || date > bounds.max || bounds.disabled.has(date)) break
		if (bounds.time) {
			const time = value.slice(11)
			const limit = timeWindow(date, bounds)
			if (value[10] !== ' ' || time !== normalizeTime(time, bounds.time) || time < limit.min || time > limit.max) break
		} else if (date !== value) break
		selected.push(value)
	}
	return selected.sort()
}

/** 反选时先排日期再补齐时段，同日按传入的起止位置补齐。显式时间仍须通过边界校验。 */
export function selectPreset(value: MioDatetimeValue, mode: 'single' | 'range', bounds: DatetimeBounds): string[] | null {
	if (mode === 'single' ? typeof value !== 'string' : !Array.isArray(value) || value.length !== 2) return null
	const values = Array.isArray(value) ? value.slice() : [value]
	if (bounds.time) {
		for (const item of values) {
			if (typeof item !== 'string') return null
		}
		if (values.length === 2 && values[0].slice(0, 10) > values[1].slice(0, 10)) values.reverse()
		for (let i = 0; i < values.length; i++) {
			if (values[i].length === 10) values[i] = combineDate(values[i], bounds, i === 1)
		}
	}
	const checked = readSelection(values, mode === 'range', bounds)
	return checked.length === values.length ? checked : null
}

/** 包含起止两端的范围长度。 */
export function rangeLabel(dates: string[], precision: MioCalendarPrecision) {
	if (dates.length < 2) return ''
	const [start, end] = dates
	if (precision === 'year') return (Number(end) - Number(start) + 1) + ' 年'
	if (precision === 'month') return (monthIndex(end) - monthIndex(start) + 1) + ' 个月'
	return (dayNumber(end) - dayNumber(start) + 1) + ' 天'
}
