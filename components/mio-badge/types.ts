import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type BadgePosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

/** 计数规则、描边与动效可继承。内容和锚点由实例决定。 */
export type BadgeConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate'>
	& Pick<MioBadgeProps, 'max' | 'showZero' | 'bordered'>

export interface MioBadgeProps {
	/** 数字使用 CountTo 滚动，字符串按原文显示。 */
	value?: number | string
	/** 只显示圆点，忽略 value。 */
	dot?: boolean
	/** 数字上限，超过时追加加号。默认 99，允许 0。 */
	max?: number
	/** 是否显示数字 0，默认隐藏。 */
	showZero?: boolean
	/** 内置徽标的底色，文字自动选择对比色。 */
	color?: string
	/** 在内置徽标外沿增加分隔描边，默认关闭。 */
	bordered?: boolean
	/** 相对默认插槽所在的角，默认右上。 */
	position?: BadgePosition
	/** 锚定时的 [水平, 垂直] 偏移，单位 px。正数向右、向下。 */
	offset?: readonly [number, number]
	/** 外层容器样式类。锚定时包含目标元素。 */
	rootClass?: string
	/** 外层容器内联样式。 */
	rootStyle?: StyleValue
}
