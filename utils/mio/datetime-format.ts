import { isCalendarDate, type CalendarUnit } from './date'
import { normalizeTime, type TimeUnit } from './time'

type Unit = CalendarUnit | TimeUnit
type Part = { field: number, text: string }

// 内部按 YYYY-MM-DD HH:mm:ss 固定位置取值，独立时间从小时的偏移量开始。
const units: Unit[] = ['year', 'month', 'day', 'hour', 'minute', 'second']
const offsets = [0, 5, 8, 11, 14, 17]
const labels = ['YYYY年', 'YYYY/MM', 'YYYY/MM/DD', 'HH', 'HH:mm', 'HH:mm:ss']

/** 识别 Day.js 的数字占位符及 [原样文字]。展示可省略部分字段，绑定格式必须能无损读回。 */
function partsOf(pattern: string | undefined, first: number, last: number, binding: boolean) {
	if (!pattern || typeof pattern !== 'string') return null
	const parts: Part[] = []
	const fields = new Set<number>()
	let variable = false
	for (const token of pattern.match(/\[[^\]]*\]|YYYY|MM?|DD?|HH?|mm?|ss?|./g) ?? []) {
		const field = 'YMDHms'.indexOf(token[0])
		if (field < 0) {
			if (token !== 'T' && /^[a-zA-Z\[\]]$/.test(token)) return null
			const text = token[0] === '[' ? token.slice(1, -1) : token
			if (/\D/.test(text)) variable = false
			parts.push({ field, text })
			continue
		}
		if (field < first || field > last || fields.has(field) || token === 'Y') return null
		// 同一串连续数字中至多允许一个变长字段，避免 111 同时表示 1 月 11 日和 11 月 1 日。
		if (token.length === 1) {
			if (binding && variable) return null
			variable = true
		}
		fields.add(field)
		parts.push({ field, text: token })
	}
	return !fields.size || (binding && fields.size !== last - first + 1) ? null : parts
}

/** 格式变化时编译一次，滚动时只读取对应字段。 */
function printer(parts: Part[], first: number) {
	return (value: string) => {
		if (!value) return ''
		return parts.map(({ field, text }) => {
			if (field < 0) return text
			const start = offsets[field] - offsets[first]
			const digits = value.slice(start, start + (field === 0 ? 4 : 2))
			return text.length === 1 ? digits.replace(/^0(\d)/, '$1') : digits
		}).join('')
	}
}

/** 日期、时间两个独立点击区各自格式化，不改变滚轮精度。 */
export function createDisplayFormat(precision: Unit, pattern?: string) {
	const last = units.indexOf(precision)
	const first = last < 3 ? 0 : 3
	const parts = partsOf(pattern, first, last, false) ?? partsOf(labels[last], first, last, false)!
	return printer(parts, first)
}

/** 只把数字字段编译成捕获组，分隔符和括号内的文字全部按字面量匹配。 */
function reader(parts: Part[], first: number, last: number) {
	const fields = parts.filter(part => part.field >= 0)
	const source = parts.map(({ field, text }) => {
		if (field < 0) return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
		return field === 0 ? '(\\d{4})' : text.length === 2 ? '(\\d{2})' : '(\\d{1,2})'
	}).join('')
	const pattern = new RegExp('^' + source + '$')
	return (value: string) => {
		const match = pattern.exec(value)
		if (!match || match[0] !== value) return null
		const digits: string[] = []
		for (let i = 0; i < fields.length; i++) {
			const n = match[i + 1]
			if (fields[i].text.length === 1 && n.length > 1 && n[0] === '0') return ''
			digits[fields[i].field] = n.padStart(2, '0')
		}
		const date = digits.slice(0, 3).join('-')
		const time = digits.slice(3).join(':')
		if (first === 0 && !isCalendarDate(date, last === 0 ? 'year' : last === 1 ? 'month' : 'day')) return ''
		if (last < 3) return date
		if (time !== normalizeTime(time, units[last] as TimeUnit)) return ''
		return first === 3 ? time : date + ' ' + time
	}
}

/** 仅传日期的边界和预设保留日期字段间的分隔符，跳过两组字段间的文字。 */
function dateReader(parts: Part[]) {
	const isDateField = (part: Part) => part.field >= 0 && part.field < 3
	const start = parts.findIndex(isDateField)
	let end = parts.length
	while (end > start && !isDateField(parts[end - 1])) end--
	const date = parts.slice(start, end)
	if (date.some(part => part.field >= 3)) return undefined
	// YYYY年M月D日 中的“日”是日期的一部分。
	if (parts[end]?.text === '日') date.push(parts[end])
	return reader(date, 0, 2)
}

function unchanged(value: string) {
	return typeof value === 'string' ? value : ''
}

/** 在组件边界逐项转换，保留单值与数组的形状。 */
export function mapSelection(value: string | string[], convert: (item: string) => string) {
	return Array.isArray(value) ? value.map(convert) : convert(value)
}

/** 绑定值严格按约定读写。边界、禁用日和预设还允许传标准值或仅传日期。 */
export function createValueFormat(precision: Unit, pattern?: string, timeOnly = false) {
	const first = timeOnly ? 3 : 0
	const last = units.indexOf(precision)
	const parts = partsOf(pattern, first, last, true)
	if (!parts) return { parse: unchanged, format: unchanged, parseInput: unchanged }
	const read = reader(parts, first, last)
	const format = printer(parts, first)
	const readDate = !timeOnly && last >= 3 ? dateReader(parts) : undefined
	const parse = (value: string) => typeof value === 'string' ? read(value) ?? '' : ''
	const parseInput = (value: string) => typeof value === 'string' ? read(value) ?? readDate?.(value) ?? value : ''
	return { parse, format, parseInput }
}
