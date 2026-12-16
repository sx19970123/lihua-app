import type { StyleValue } from 'vue'

export type MioProgressPhase = 'preparing' | 'running' | 'finishing' | 'completed' | 'failed'
export type MioProgressSize = 'small' | 'default' | 'large'

export interface MioProgressProps {
	/** 实际进度百分比，限制在 0 到 100。 */
	value?: number
	/** 任务阶段。默认按 running 展示，不根据数值推断业务结果。 */
	phase?: MioProgressPhase
	/** 常驻展开并显示读数，默认仅按下时展开。 */
	thick?: boolean
	/** 进行中在已填充部分播放脉冲。 */
	pulse?: boolean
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
	/** 是否在展开的轨道内显示读数。 */
	showValue?: boolean
	/** 根据实际数值和阶段生成短文本，返回空串隐藏读数。 */
	valueFormatter?: (value: number, phase: MioProgressPhase) => string
	/** 作用于包住轨道与触摸区域的外壳。 */
	rootClass?: string
	/** 同一外壳的内联样式。 */
	rootStyle?: StyleValue
}
