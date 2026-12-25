import type { StyleValue } from 'vue'
import type { MioMotion, MioSize } from '../../shared/mio/config/types/base'
import type { MioProgressContext, MioProgressValueProps } from '../../shared/mio/progress/types'

export type { MioProgressContext, MioProgressPhase } from '../../shared/mio/progress/types'
export type MioProgressSize = MioSize

/** 进度读数在底轨和填充上按各自的前景色绘制。 */
export interface MioProgressSlotProps extends MioProgressContext {
	/** 应用 valueFormatter 后的文本。 */
	text: string
	/** 常驻粗轨或正在按住展开。 */
	expanded: boolean
	/** 当前绘制层的建议前景色。 */
	color: string
}

export interface MioProgressProps extends MioProgressValueProps {
	/** 常驻粗轨，读数放在轨道内。 */
	thick?: boolean
	/** 允许按住细轨展开，不修改进度。 */
	pressable?: boolean
	/** 完整云雾或基础单层扫光。 */
	motion?: MioMotion
	/** 轨道静止与展开时的粗细档位。 */
	size?: MioProgressSize
	/** 自定义静止厚度，单位 px。展开时不小于该值。 */
	trackSize?: number
	/** 进度色，支持语义色、预设色、HEX 和双色线性渐变。失败时使用危险色。 */
	color?: string
	/** 未填充轨道的单色。 */
	trackColor?: string
	/** 作用于包住轨道与触摸区域的外壳。 */
	rootClass?: string
	/** 同一外壳的内联样式。 */
	rootStyle?: StyleValue
}

/** 仅继承外观与交互偏好。范围、实际值、阶段和自定义读数由实例提供。 */
export type ProgressConfig = Pick<MioProgressProps,
	'size' | 'thick' | 'pressable' | 'showValue' | 'pulse' | 'motion' | 'color' | 'trackColor'>
