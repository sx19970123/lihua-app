import type { StyleValue } from 'vue'
import type { MioTextOverflow } from '@/components/mio-text/types'

export type MioDividerType = 'solid' | 'dashed' | 'dotted'
export type MioDividerPosition = 'left' | 'center' | 'right'

export interface MioDividerProps {
	/** 横线或竖线的外层样式类。 */
	rootClass?: string
	/** 外层样式，border-color 同时设置内部线段颜色。 */
	rootStyle?: StyleValue
	/** 线型，默认实线。 */
	type?: MioDividerType
	/** 默认将线宽缩至一半。 */
	hairline?: boolean
	/** 横线中间的文字。默认插槽优先，纯空白按无文字处理。 */
	text?: string
	/** 内置文字默认居中换行，也可单行省略或超宽时滚动。 */
	overflow?: MioTextOverflow
	/** 横线中的内容位置，默认居中。 */
	position?: MioDividerPosition
	/** 显示竖线，忽略文字和插槽。 */
	vertical?: boolean
	/** 取消分割线两侧的默认留白。 */
	noMargin?: boolean
}

/** 只继承线条外观，内容与布局由实例决定。 */
export type DividerConfig = Pick<MioDividerProps, 'type' | 'hairline'>
