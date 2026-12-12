import { dayNumber, daysInMonth, monthLabel, twoDigits } from '@/utils/mio/date'
import { MIO_ICON_SIZE, MIO_GAP_MD, MIO_GAP_SM, MIO_LEADING_BASE, MIO_LEADING_LG, MIO_LEADING_SM, MIO_RADIUS_MD } from '@/utils/mio/tokens'
import type { CalendarColors } from '@/components/shared/mio/calendar-colors'
import { CALENDAR_CHIP_WIDTH, CALENDAR_METRICS } from '../tokens'
import type { MioCalendarCell, MioCalendarMark, MioCalendarPrecision, MioCalendarSize } from '../types'

export interface GridOptions {
	unit: MioCalendarPrecision
	min: string
	max: string
	selected: string[]
	range?: boolean
	disabledDates?: string[]
	marks?: MioCalendarMark[]
	today?: string
	weekStart?: number
	compact?: boolean
	/** 仅主网格的业务插槽使用，翻页和点选始终使用标准值。 */
	format?: (value: string) => string
}

/** 计算固定六周高度，切换月份、年份时保持外部容器不动。 */
export function calendarSize(size: MioCalendarSize) {
	const small = size === 'small'
	const large = size === 'large'
	const line = small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE
	const { row, item } = CALENDAR_METRICS[size] ?? CALENDAR_METRICS.default
	const week = line + MIO_GAP_MD
	return {
		row, week, item, body: row * 6 + week,
		text: small ? 'mio-t-sm' : large ? 'mio-t-lg' : 'mio-t-base',
		title: small ? 'mio-t-base' : large ? 'mio-t-xl' : 'mio-t-lg',
		icon: MIO_ICON_SIZE[size] ?? MIO_ICON_SIZE.default
	}
}

/** 周标题和月首偏移共用同一周起点。 */
export function weekOffset(input: number) {
	return Number.isInteger(input) && input >= 0 && input <= 6 ? input : 0
}

/** 年页显示二十年，月页显示全年，日页在月头、月尾留空。 */
function layout(index: number, options: GridOptions) {
	if (options.unit === 'year') return { offset: 0, count: 20, columns: 5, rows: 4 }
	if (options.unit === 'month') return { offset: 0, count: 12, columns: options.compact ? 6 : 3, rows: options.compact ? 2 : 4 }
	const count = daysInMonth(Math.floor(index / 12), index % 12 + 1)
	// 1970 年第一天是周四，负数取余也需归入 0–6。
	const offset = ((dayNumber(monthLabel(index) + '-01') + 4 - (options.weekStart ?? 0)) % 7 + 7) % 7
	return { offset, count, columns: 7, rows: 6 }
}

/** 将页内序号映射为标准日期和显示文案。 */
function identity(unit: MioCalendarPrecision, page: number, ordinal: number) {
	if (unit === 'year') {
		const value = String(page * 20 + ordinal - 1).padStart(4, '0')
		return { value, label: value }
	}
	if (unit === 'month') return { value: monthLabel(page * 12 + ordinal - 1), label: ordinal + '月' }
	return { value: monthLabel(page) + '-' + twoDigits(ordinal), label: String(ordinal) }
}

type GridEntry = { value: string, cell: MioCalendarCell, markColor: string }

/** 一行只铺一条底色。实际端点连接到圆心，跨行和跨月处收圆。 */
function rowBand(cells: (GridEntry | null)[], rounded: boolean, item: number, tint: string) {
	const first = cells.findIndex(entry => entry?.cell.inRange)
	if (first < 0) return null
	let last = first
	while (cells[last + 1]?.cell.inRange) last++
	const start = cells[first]!.cell.selected
	const end = cells[last]!.cell.selected
	if (first === last && start) return null
	// 圆形端点的上下弧线高出连接带，圆角矩形保持等高。
	const height = rounded ? item : item - MIO_GAP_SM
	const radius = (rounded ? MIO_RADIUS_MD : height / 2) + 'px'
	const left = (first + (start ? 0.5 : 0)) * 100 / cells.length
	const right = (cells.length - last - 1 + (end ? 0.5 : 0)) * 100 / cells.length
	return {
		position: { left: left + '%', right: right + '%' },
		fill: {
			backgroundColor: tint, height: height + 'px',
			borderTopLeftRadius: start ? '0px' : radius, borderBottomLeftRadius: start ? '0px' : radius,
			borderTopRightRadius: end ? '0px' : radius, borderBottomRightRadius: end ? '0px' : radius
		}
	}
}

/** 仅在当前物理页的内容或选择发生变化时计算该页格子。 */
export function gridRows(page: number, options: GridOptions, colors: CalendarColors, rounded: boolean, item: number) {
	const { offset, count, columns, rows } = layout(page, options)
	const disabled = new Set(options.disabledDates)
	const selected = new Set(options.selected)
	const marks = new Map(options.marks?.map(mark => [mark.date, mark] as const))
	const [from, to] = options.selected
	return Array.from({ length: rows }, (_, row) => {
		const cells = Array.from({ length: columns }, (_, column) => {
			const n = row * columns + column - offset + 1
			if (n < 1 || n > count || (page === 0 && options.unit === 'year' && n === 1)) return null
			const { value, label } = identity(options.unit, page, n)
			const blocked = value < options.min || value > options.max || disabled.has(value)
			const picked = !blocked && selected.has(value)
			const today = options.today?.slice(0, value.length) === value
			const inRange = options.range === true && from < to && value >= from && value <= to
			const color = blocked ? colors.disabled : picked ? colors.solid : today ? colors.surfaceAccent : colors.normal
			const formatted = options.format ? options.format(value) : value
			const mark = marks.get(value)
			const cell: MioCalendarCell = {
				value: formatted, label, color, today, disabled: blocked, selected: picked, inRange,
				mark: mark && formatted !== value ? { ...mark, date: formatted } : mark
			}
			return { value, cell, markColor: blocked || picked ? color : colors.surfaceAccent }
		})
		const band = options.range && from < to ? rowBand(cells, rounded, item, colors.tint) : null
		return { cells, band }
	})
}

/** 选中背景直接在整格内居中，圆形从同一个直径计算宽、高和半径。 */
export function calendarChipStyle(unit: MioCalendarPrecision, rounded: boolean, size: number) {
	const height = size + 'px'
	const borderRadius = (rounded ? MIO_RADIUS_MD : size / 2) + 'px'
	if (unit === 'day' && !rounded) return { width: height, height, borderRadius }
	if (unit === 'month') return { width: CALENDAR_CHIP_WIDTH, height, borderRadius, maxWidth: size * 2 + MIO_GAP_SM + 'px' }
	return { width: CALENDAR_CHIP_WIDTH, height, borderRadius }
}

/** 主网格和年月面板共用两份样式，重用格子时显式移除旧选中底色。 */
export function calendarChips(unit: MioCalendarPrecision, rounded: boolean, size: number, accent: string) {
	const shape = calendarChipStyle(unit, rounded, size)
	return {
		normal: { ...shape, backgroundColor: 'transparent' },
		picked: { ...shape, backgroundColor: accent }
	}
}
