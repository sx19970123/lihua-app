import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

/** 数位排版与滚动偏好可继承。目标、精度、模式和单位由实例决定。 */
export type CountToConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate'>
	& Pick<MioCountToProps, 'direction' | 'tabularDigits' | 'separator' | 'decimalSeparator' | 'trimTrailingZeros'>

export interface MioCountToProps {
	/** 目标值。后续变化从当前画面接续。 */
	value: number
	/** 仅首次挂载时使用。省略时直接显示目标值。 */
	from?: number
	/** 连续计数，或只滚动有变化的数位。 */
	mode?: 'count' | 'roll'
	/** 连续计数时让每位数字等宽。逐位滚动始终等宽。 */
	tabularDigits?: boolean
	/** 逐位滚动方向。默认递增向上、递减向下，也可固定方向。 */
	direction?: 'auto' | 'up' | 'down'
	/** 固定小数位数，省略时按数值自动判断。 */
	precision?: number
	/** 整数部分不足时在左侧补零。 */
	minDigits?: number
	/** 每三位整数插入的分隔符，默认不分组。 */
	separator?: string
	/** 小数分隔符，默认使用英文句点。 */
	decimalSeparator?: string
	/** 四舍五入后去掉小数末尾的零，小数部分为空时一并去掉分隔符。 */
	trimTrailingZeros?: boolean
	/** 数字前的固定文字，同名插槽优先。 */
	prefix?: string
	/** 数字后的固定文字，同名插槽优先。 */
	suffix?: string
	/** 作用于数字外壳的样式类。 */
	rootClass?: string
	/** 外壳内联样式，文字样式应用到各数位。 */
	rootStyle?: StyleValue
}

export type MioCountToEmit = {
	/** 最新一次变化到达目标值。 */
	(e: 'finish'): void
}
