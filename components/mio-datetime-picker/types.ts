import type { StyleValue } from 'vue'
import type { MioCalendarActionPanel, MioCalendarPrecision, MioCalendarShape, MioCalendarSize } from '@/components/mio-calendar/types'
import type { MioTimePrecision } from '@/components/mio-time-picker/types'

export type MioDatetimePrecision = MioCalendarPrecision | MioTimePrecision
export type MioDatetimeValue = string | string[]

export type MioDatetimeActionPanel = Omit<MioCalendarActionPanel, 'mode' | 'precision'> & {
	mode: 'single' | 'range'
	precision: MioDatetimePrecision
}

export interface MioDatetimePickerProps {
	/** 单选为字符串，范围为起止数组，只有起点时保留一项。省略时由组件保存选择。 */
	modelValue?: MioDatetimeValue
	/** 主色可用语义名、预设色名或 HEX。省略或无效时使用当前主题主色。 */
	color?: string
	/** 点击一次选中，或连续点击两次选择范围。 */
	mode?: 'single' | 'range'
	/** 从 YYYY-MM-DD HH:mm:ss 截至指定单位，默认精确到秒。 */
	precision?: MioDatetimePrecision
	/** 底部日期的显示格式，可省略字段，例如 M月D日。 */
	dateFormat?: string
	/** 底部时间的显示格式，例如 HH:mm。省略秒不改变选值精度。 */
	timeFormat?: string
	/** 绑定值和事件格式。需覆盖所选精度的所有字段，默认按精度截取 YYYY-MM-DD HH:mm:ss。 */
	valueFormat?: string
	/** 含边界，格式与选中值一致。带时间时可省略时段，默认从当天零点开始。 */
	min?: string
	/** 含边界，省略时段时默认到当天结束。 */
	max?: string
	/** 禁用的年、月或日期。带时间时使用日期部分禁用整天，范围仅限制起止端点。 */
	disabledDates?: string[]
	/** 一周首日，0 表示周日。 */
	weekStartsOn?: number
	/** 允许左右滑动日历翻页。 */
	swipeable?: boolean
	/** 右上角操作入口，默认隐藏。编辑时间时临时隐藏。 */
	showAction?: boolean
	/** 日历选中项的外形。 */
	shape?: MioCalendarShape
	/** 日历和时间滚轮的尺寸。 */
	size?: MioCalendarSize
	/** 两个样式入口作用于包含日历和时间摘要的外壳。 */
	rootClass?: string
	rootStyle?: StyleValue
}
