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
	/** 等待期间锁定操作；普通模式同时显示滑钮加载指示器。 */
	loading?: boolean
	/** 返回 true 才提交，拒绝或抛错时滑回原端。 */
	beforeChange?: (next: SwitchValue, current: SwitchValue) => boolean | Promise<boolean>
	/** 轨道字号、行高与内距档位。 */
	size?: SwitchSize
	/** 滑钮的静止轮廓。 */
	thumbShape?: 'capsule' | 'circle'
	/** iOS 26+ 开启后使用 UISwitch，轨道内容、尺寸、形状及玻璃动效选项由系统接管。 */
	glass?: GlassOptions
	/** 两端轨道的主题基准色。 */
	checkedColor?: string
	uncheckedColor?: string
	/** 对应端露出的轨道文字和图标。 */
	checkedText?: string
	uncheckedText?: string
	checkedIcon?: IconName
	uncheckedIcon?: IconName
	/** 普通模式作用于轨道，系统开关模式作用于原生宿主。 */
	rootClass?: string
	rootStyle?: StyleValue
}
