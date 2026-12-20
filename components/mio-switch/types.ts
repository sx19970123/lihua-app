import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type SwitchValue = boolean | number | string
export type SwitchSize = MioSize

export interface SwitchProps {
	/** 传入时以父值为准；省略时由开关自行保存状态。 */
	modelValue?: SwitchValue
	/** 开启时的业务值。 */
	checkedValue?: SwitchValue
	/** 关闭时的业务值。 */
	uncheckedValue?: SwitchValue
	/** 禁用时使用灰阶，仅读时保持正常外观。 */
	disabled?: boolean
	readonly?: boolean
	/** 等待期间锁定操作；普通开关同时显示加载指示器。 */
	loading?: boolean
	/** 返回 true 才提交。确认失败时保留已提交的值。 */
	beforeChange?: (next: SwitchValue, current: SwitchValue) => boolean | Promise<boolean>
	/** 自绘轨道的尺寸档。 */
	size?: SwitchSize
	/** 滑钮的静止轮廓。 */
	thumbShape?: 'capsule' | 'circle'
	/** 自绘把手最多拉长的距离（px），默认 12。设为 0 关闭拉长，仍可滑动和撞边压缩。 */
	maxStretch?: number
	/** 拖过端点时自绘轨道与滑钮一起拉伸，默认开启。 */
	elastic?: boolean
	/** 自绘开关拖入端点区或确认切换时轻震，同一端点松手不重复。默认开启。 */
	haptic?: boolean
	/** iOS 26+ 可选 UISwitch，默认关闭。轨道内容、滑钮形状和自绘动效仅用于普通开关。 */
	useNative?: boolean
	/** 滑钮单色，支持语义色、预设色和十六进制色值。省略时使用各自默认色。 */
	thumbColor?: string
	/** 两端轨道的主题基准色。 */
	checkedColor?: string
	uncheckedColor?: string
	/** 对应端露出的轨道文字和图标。 */
	checkedText?: string
	uncheckedText?: string
	checkedIcon?: IconName
	uncheckedIcon?: IconName
	/** 作用于当前开关外壳，包含轨道或控件宿主。 */
	rootClass?: string
	rootStyle?: StyleValue
}

export interface SwitchConfig extends
	Pick<MioGlobalConfig, 'size' | 'round' | 'disabled' | 'readonly' | 'motion' | 'frameRate' | 'haptic'>,
	Pick<SwitchProps, 'elastic' | 'maxStretch' | 'checkedColor' | 'uncheckedColor' | 'thumbColor'> {}
