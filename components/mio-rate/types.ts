import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'

export type RateSize = 'small' | 'default' | 'large'

export interface RateProps {
	/** 已确认的分值，0 表示未评分。省略时在组件内保存。 */
	modelValue?: number
	/** 图标总数，也是满分。 */
	count?: number
	/** 用户可选择整星或半星，外部小数值按实际比例展示。 */
	step?: 1 | 0.5
	/** 再次点选相同分值时清零。 */
	clearable?: boolean
	/** 允许横滑预览并在松手时确认。 */
	swipeable?: boolean
	/** 保留当前配色并停止交互。 */
	readonly?: boolean
	/** 置灰整组并停止交互。 */
	disabled?: boolean
	/** 图标与触区的尺寸档。 */
	size?: RateSize
	/** 图标字号，单位 px。 */
	iconSize?: number
	/** 相邻图标盒之间的距离，单位 px，按最小触区修正。 */
	gap?: number
	/** 选中图标的名字，支持扩展图标库。 */
	icon?: IconName
	/** 未选图标，默认沿用选中图标。 */
	inactiveIcon?: IconName
	/** 单色或等距的分值颜色节点，可混用预设名、语义名和 HEX 色号。 */
	color?: string | string[]
	/** 开启按压、接力、滑过和粒子动效。 */
	animated?: boolean
	/** 点击加分时从最后一颗图标散出同形粒子。 */
	burst?: boolean
	/** 允许粒子出现的最低得分比例，范围 0 到 1。 */
	burstThreshold?: number
	/** 点选或滑过分档时提供轻触感。 */
	haptic?: boolean
	/** 作用于整组外壳的样式类。 */
	rootClass?: string
	/** 作用于整组外壳的内联样式。 */
	rootStyle?: StyleValue
}

export interface RateIconSlot {
	/** 从 0 开始的图标序号。 */
	index: number
	/** 该图标的填充比例，范围 0 到 1。 */
	fill: number
	/** 当前分值对应的主题色。 */
	color: string
	/** 未选部分的颜色。 */
	inactiveColor: string
	/** 图标尺寸，单位 px。 */
	size: number
}

export type RateEmit = {
	/** 点选或横滑完成且分值有变化时同步模型。 */
	(e: 'update:modelValue', value: number): void
	/** 每次有效操作只通知一次最终分值。 */
	(e: 'change', value: number): void
	/** 横滑中的临时分值，预览结束或取消时传 null。 */
	(e: 'preview', value: number | null): void
}
