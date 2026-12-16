import type { StyleValue } from 'vue'
import type { MioProgressPhase } from '../../shared/mio/progress/types'

export type { MioProgressPhase }
export type MioProgressCircleVariant = 'ring' | 'sector'
export type MioProgressCircleStatus = 'success' | 'warning' | 'error'

export interface MioProgressCircleProps {
	/** 实际进度 0–100。100 本身不表示任务已经完成。 */
	value?: number
	/** Sard 的百分比写法，value 优先。 */
	percent?: number
	phase?: MioProgressPhase
	/** 独立的视觉状态，不修改数值和阶段。 */
	status?: MioProgressCircleStatus
	variant?: MioProgressCircleVariant
	/** 外径。数字或 px 指定像素，百分比以被覆盖元素的短边为准。 */
	size?: number | string
	/** 线宽 px，优先于 thickness。省略时随外径缩放。 */
	strokeWidth?: number
	/** 线宽占外径的百分比，如 6 表示 6%。 */
	thickness?: number
	/** 进度色与轨道色，支持语义色、预设色或 HEX。扇形的轨道色用于外环。 */
	color?: string
	trackColor?: string
	/** 包裹内容时叠加局部遮罩，进度默认使用白色。 */
	mask?: boolean
	/** 传统圆环的内置读数。默认仅在独立显示时开启，#center 优先。 */
	showValue?: boolean
	valueFormatter?: (value: number, phase: MioProgressPhase) => string
	/** 作用于圆环或包裹默认插槽的外壳。 */
	rootClass?: string
	rootStyle?: StyleValue
}
