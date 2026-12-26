import type { StyleValue } from 'vue'
import type { MioMotion } from '../../shared/mio/config/types/base'
import type { MioProgressContext, MioProgressPhase } from '../../shared/mio/progress/types'

export type { MioProgressContext, MioProgressPhase }
export type MioProgressCircleVariant = 'ring' | 'sector'
export type MioProgressCircleStatus = 'success' | 'warning' | 'error'

/** 环心使用当前任务的真实读数，不受弧线补间影响。 */
export interface MioProgressCircleSlotProps extends MioProgressContext {
	/** 环心文字的建议前景色。 */
	color: string
}

export interface MioProgressCircleProps {
	/** 当前值，优先于 percent。达到上限后仍由 phase 决定是否完成。 */
	value?: number
	/** 进度下限，默认 0。 */
	min?: number
	/** 进度上限，默认 100。 */
	max?: number
	/** 兼容 Sard 的百分比写法，始终按 0–100 换算到当前范围。 */
	percent?: number
	/** 任务阶段，默认 running。 */
	phase?: MioProgressPhase
	/** 独立的视觉状态，不修改数值和阶段。 */
	status?: MioProgressCircleStatus
	/** 默认使用圆环，扇形模式不显示环心内容。 */
	variant?: MioProgressCircleVariant
	/** 完整动效或仅保留追值、旋转和简短淡出。 */
	motion?: MioMotion
	/** 外径。数字或 px 指定像素，百分比以被覆盖元素的短边为准。 */
	size?: number | string
	/** 线宽 px，优先于 thickness。省略时随外径缩放。 */
	strokeWidth?: number
	/** 线宽占外径的百分比，如 6 表示 6%。 */
	thickness?: number
	/** 进度单色，支持语义色、预设色或 HEX。 */
	color?: string
	/** 轨道单色，扇形模式用于外环。 */
	trackColor?: string
	/** 包裹内容时叠加局部遮罩，进度默认使用白色。 */
	mask?: boolean
	/** 传统圆环的内置读数。默认仅在独立显示时开启，#center 优先。 */
	showValue?: boolean
	/** 前两个参数保留百分比和阶段，第三个参数提供实际值和范围。 */
	valueFormatter?: (percent: number, phase: MioProgressPhase, context: MioProgressContext) => string
	/** 作用于圆环或包裹默认插槽的外壳。 */
	rootClass?: string
	/** 同一外壳的内联样式。 */
	rootStyle?: StyleValue
}

/** 尺寸随宿主变化，阶段、状态、范围和插槽由实例决定。 */
export type ProgressCircleConfig = Pick<MioProgressCircleProps, 'motion' | 'variant' | 'color' | 'trackColor' | 'showValue'>
