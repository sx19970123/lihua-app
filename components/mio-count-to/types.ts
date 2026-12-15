import type { StyleValue } from 'vue'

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
	/** 动画时长（毫秒），0 表示直接更新。 */
	duration?: number
	/** 固定小数位数，省略时按数值自动判断。 */
	precision?: number
	/** 整数部分不足时在左侧补零。 */
	minDigits?: number
	/** 每三位整数插入的分隔符，默认不分组。 */
	separator?: string
	/** 作用于数字外壳的样式类。 */
	rootClass?: string
	/** 外壳内联样式，文字样式应用到各数位。 */
	rootStyle?: StyleValue
}

export type MioCountToEmit = {
	/** 最新一次变化到达目标值。 */
	(e: 'finish'): void
}
