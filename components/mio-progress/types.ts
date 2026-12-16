import type { StyleValue } from 'vue'
import type { MioProgressValueProps } from '../../shared/mio/progress/types'

export type { MioProgressPhase } from '../../shared/mio/progress/types'
export type MioProgressSize = 'small' | 'default' | 'large'

export interface MioProgressProps extends MioProgressValueProps {
	/** 常驻展开并显示读数，默认仅按下时展开。 */
	thick?: boolean
	/** 允许按压查看和横向轻拉，手势不修改进度。 */
	pressable?: boolean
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
