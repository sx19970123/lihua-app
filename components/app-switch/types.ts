import type { StyleValue } from 'vue'
import type { IconName } from '@/components/app-icon/types'
import type { GlassOptions } from '@/utils/components/glass'

export type SwitchValue = boolean | number | string
export type SwitchSize = 'small' | 'default' | 'large'

export interface SwitchProps {
	/** 已提交的业务值，以及两端对应的值。 */
	modelValue?: SwitchValue
	checkedValue?: SwitchValue
	uncheckedValue?: SwitchValue
	/** 禁用时使用灰阶，仅读时保持正常外观。 */
	disabled?: boolean
	readonly?: boolean
	/** 在当前端显示等待指示器并锁定操作。 */
	loading?: boolean
	/** 返回 true 才提交，拒绝或抛错时滑回原端。 */
	beforeChange?: (next: SwitchValue, current: SwitchValue) => boolean | Promise<boolean>
	/** 轨道字号、行高与内距档位。 */
	size?: SwitchSize
	/** 滑钮的静止轮廓。 */
	thumbShape?: 'capsule' | 'circle'
	/** 玻璃仅作用于滑钮。 */
	glass?: GlassOptions
	/** 两端轨道的主题基准色。 */
	checkedColor?: string
	uncheckedColor?: string
	/** 对应端露出的轨道文字和图标。 */
	checkedText?: string
	uncheckedText?: string
	checkedIcon?: IconName
	uncheckedIcon?: IconName
	/** 各平台均作用于轨道外壳。 */
	rootClass?: string
	rootStyle?: StyleValue
}
