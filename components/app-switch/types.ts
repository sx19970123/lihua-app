import type { StyleValue } from 'vue'
import type { IconName } from '@/components/app-icon/types'

export type SwitchValue = boolean | number | string
export type SwitchSize = 'small' | 'default' | 'large'

export interface SwitchProps {
	/** 传入时以父值为准；省略时由开关自行保存状态。 */
	modelValue?: SwitchValue
	checkedValue?: SwitchValue
	uncheckedValue?: SwitchValue
	/** 禁用时使用灰阶，仅读时保持正常外观。 */
	disabled?: boolean
	readonly?: boolean
	/** 等待期间锁定操作；普通开关同时显示加载指示器。 */
	loading?: boolean
	/** 返回 true 才提交。普通开关确认后滑动，系统开关在确认失败时恢复原值。 */
	beforeChange?: (next: SwitchValue, current: SwitchValue) => boolean | Promise<boolean>
	/** 普通开关的尺寸，小、中、大号轨道高度分别为 24、28、32px。 */
	size?: SwitchSize
	/** 滑钮的静止轮廓。 */
	thumbShape?: 'capsule' | 'circle'
	/** 自绘把手最多拉长的距离（px），默认 12。设为 0 关闭拉长，仍可滑动和撞边压缩。 */
	maxStretch?: number
	/** 自绘开关拖入端点区或确认切换时轻震，同一端点松手不重复。默认开启。 */
	haptic?: boolean
	/** iOS 26+ 可选 UISwitch，默认关闭。轨道内容、滑钮形状和自绘动效仅用于普通开关。 */
	useNative?: boolean
	/** 两种模式的滑钮单色，支持语义色、预设色和十六进制色值。省略时使用各自默认色。 */
	thumbColor?: string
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
