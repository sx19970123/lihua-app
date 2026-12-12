/** 公历日期按日历值处理。仅取今天时读本地时区，网格和天数差统一按 UTC 计算。 */
export type CalendarUnit = 'year' | 'month' | 'day'

/** 月、日补足两位。 */
export function twoDigits(value: number) {
	return String(value).padStart(2, '0')
}

/** 月序号从公元 0 年 1 月开始，用于跨年翻页。 */
export function monthIndex(value: string) {
	return Number(value.slice(0, 4)) * 12 + (value.length >= 7 ? Number(value.slice(5, 7)) - 1 : 0)
}

/** 月序号还原为 YYYY-MM。 */
export function monthLabel(index: number) {
	return String(Math.floor(index / 12)).padStart(4, '0') + '-' + twoDigits(index % 12 + 1)
}

/** 使用完整年份，避免 Date.UTC 将 0–99 年映射到 1900 年代。 */
function utcDate(year: number, month: number, day: number) {
	const date = new Date(0)
	date.setUTCFullYear(year, month - 1, day)
	return date
}

/** 传入从 1 开始的月份，取得当月最后一天的日号。 */
export function daysInMonth(year: number, month: number) {
	return utcDate(year, month + 1, 0).getUTCDate()
}

/** 校验固定宽度的公历值，拒绝不存在的日期和隐式进位。 */
export function isCalendarDate(value: string, precision: CalendarUnit = 'day') {
	if (typeof value !== 'string') return false
	const pattern = precision === 'year' ? /^\d{4}$/ : precision === 'month' ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/
	if (!pattern.test(value)) return false
	const year = Number(value.slice(0, 4))
	if (!year || precision === 'year') return year > 0
	const month = Number(value.slice(5, 7))
	if (month < 1 || month > 12) return false
	if (precision === 'month') return true
	const day = Number(value.slice(8))
	return day >= 1 && day <= daysInMonth(year, month)
}

/** 有效的 YYYY-MM-DD 到 1970-01-01 的整天数，供周几和区间长度计算。 */
export function dayNumber(value: string) {
	return utcDate(Number(value.slice(0, 4)), Number(value.slice(5, 7)), Number(value.slice(8, 10))).getTime() / 86400000
}

/** 返回用户本地的今天。 */
export function localToday() {
	const date = new Date()
	return monthLabel(date.getFullYear() * 12 + date.getMonth()) + '-' + twoDigits(date.getDate())
}

/** 默认浏览 1900–2099 年。只指定一端且超出默认年代时，放宽另一端。 */
export function calendarBounds(min?: string, max?: string, precision: CalendarUnit = 'day') {
	const from = min && isCalendarDate(min, precision) ? min : ''
	const to = max && isCalendarDate(max, precision) ? max : ''
	const length = precision === 'year' ? 4 : precision === 'month' ? 7 : 10
	return {
		min: from || (to && to < '1900' ? '0001-01-01' : '1900-01-01').slice(0, length),
		max: to || (from > '2099-12-31' ? '9999-12-31' : '2099-12-31').slice(0, length)
	}
}
