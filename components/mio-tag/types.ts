import type { StyleValue } from 'vue'
import type { GlassOptions } from '@/utils/mio/components/glass'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type TagSize = MioSize
export type TagVariant = 'filled' | 'outlined' | 'solid'

export interface MioTagProps {
	/** 普通和玻璃模式下均作用于可见标签外壳。 */
	rootClass?: string
	/** 标签外壳的内联样式。 */
	rootStyle?: StyleValue
	/** 标签文本，默认插槽优先。 */
	text?: string
	/** 内置文本允许折行，默认单行省略。 */
	wrap?: boolean
	/** 前置图标，可被同名插槽覆盖。 */
	icon?: string
	/** 语义色、预设色、色值或实底渐变。 */
	color?: string
	/** 填充与描边样式。 */
	variant?: TagVariant
	/** 标签文字与图标档位。 */
	size?: TagSize
	/** 启用胶囊外形。 */
	round?: boolean
	/** 按可见内容调整两侧内距，默认开启。 */
	opticalAlignment?: boolean
	/** 点击主体请求切换选中状态。 */
	checkable?: boolean
	/** 当前选中状态。 */
	checked?: boolean
	/** 为可选标签预留选中对勾的位置。 */
	showCheck?: boolean
	/** 显示独立的关闭按钮。 */
	closable?: boolean
	/** 降低不透明度，禁止选择与关闭。 */
	disabled?: boolean
	/** 保持正常外观，禁止选择与关闭。 */
	readonly?: boolean
	/** 控制显隐。首次挂载直接展示，后续变化播放进退场。 */
	show?: boolean
	/** 使用系统玻璃表面。 */
	glass?: GlassOptions
}

export type TagConfig = Pick<MioGlobalConfig, 'size' | 'round' | 'motion'>
	& Pick<MioTagProps, 'variant' | 'color' | 'opticalAlignment'>
