import type { StyleValue } from 'vue'
import type { CalendarUnit } from '@/utils/mio/date'

export type MioCalendarPrecision = CalendarUnit
export type MioCalendarShape = 'circle' | 'rounded'
export type MioCalendarSize = 'small' | 'default' | 'large'
export type MioCalendarMode = 'single' | 'multiple' | 'range'
export type MioCalendarValue = string | string[]

/** 右上角的点击区域由日历提供，插槽只绘制图标。 */
export interface MioCalendarActionIcon {
	active: boolean
	size: number
	color: string
	clear(): void
}

export interface MioCalendarActionPanel {
	value: MioCalendarValue
	mode: MioCalendarMode
	precision: MioCalendarPrecision
	min?: string
	max?: string
	/** 回填整个选值，校验失败时返回 false 并保留面板。 */
	select(value: MioCalendarValue): boolean
	clear(): void
	close(): void
}

export interface MioCalendarMark {
	/** 与选择精度一致的公历值。 */
	date: string
	/** 单行简短备注，文字优先于圆点。 */
	text?: string
	/** 显示小圆点。 */
	dot?: boolean
}

export interface MioCalendarCell {
	/** 日期、月份或年份，格式与模型一致。 */
	value: string
	/** 默认文案和随选中、禁用状态变化的前景色。 */
	label: string
	color: string
	today: boolean
	disabled: boolean
	selected: boolean
	inRange: boolean
	mark?: MioCalendarMark
}

export interface MioCalendarProps {
	/** 单选为字符串，多选和范围为数组，按 valueFormat 读写。 */
	modelValue?: MioCalendarValue
	/** 主色可用语义名、预设色名或 HEX。省略或无效时使用当前主题主色。 */
	color?: string
	/** 模型、事件与插槽的日期格式，默认按精度使用 YYYY、YYYY-MM 或 YYYY-MM-DD。 */
	valueFormat?: string
	/** 浏览月份 YYYY-MM，独立于选中值。 */
	visibleMonth?: string
	/** 选择粒度，默认为日。 */
	precision?: MioCalendarPrecision
	/** 单选、多选或连续选取起止两端。 */
	mode?: MioCalendarMode
	/** 最小可选值，含边界，与选择精度一致。 */
	min?: string
	/** 最大可选值，含边界，与选择精度一致。 */
	max?: string
	/** 以下值不能点击，范围选取时不可作为端点。 */
	disabledDates?: string[]
	/** 一周的起始日，0 表示周日，1 表示周一。 */
	weekStartsOn?: number
	/** 月、年、日网格共用的选中外形。 */
	shape?: MioCalendarShape
	/** 网格字号和行距档位。 */
	size?: MioCalendarSize
	/** 允许手势翻页，默认开启。 */
	swipeable?: boolean
	/** 右上角操作入口，默认隐藏。提供 action-panel 时切换面板，否则触发 action。 */
	showAction?: boolean
	/** 显示 panel 插槽并暂停日期交互，panel-actions 替换翻页箭头。点留白时通过 update:panelOpen 请求关闭。 */
	panelOpen?: boolean
	/** 为指定的日期、月份或年份补充简短信息。 */
	marks?: MioCalendarMark[]
	/** 两个样式入口作用于包含标题、网格和页脚的日历容器。 */
	rootClass?: string
	rootStyle?: StyleValue
}

export interface MioCalendarExpose {
	/** 支持 valueFormat 和标准年月日、年月或年份。定位时收起选择层，保留选中值。 */
	locate(value: string): void
	/** 收起年月面板，保持浏览位置。自定义面板打开时请求关闭。 */
	collapse(): void
}
