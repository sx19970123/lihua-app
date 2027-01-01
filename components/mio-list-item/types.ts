import type { StyleValue } from 'vue'
import type { IconProps } from '@/components/mio-icon/types'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export interface MioListItemProps {
	/** 作用于包含按压反馈和行内操作的整行外壳。 */
	rootClass?: string
	/** 整行外壳的内联样式。 */
	rootStyle?: StyleValue
	/** 主标题，可由 #title 替换。 */
	title?: string | number
	/** 标题下的说明。 */
	description?: string
	/** 字段值，数字 0 也会显示。 */
	value?: string | number
	/** 值下方的辅助信息。 */
	extra?: string
	/** 标题前的图标，也可以用 #icon 放头像。 */
	icon?: IconProps['name']
	/** 在标题前显示必填标记，不执行校验。 */
	required?: boolean
	/** 值与标题左右并排或上下排列。 */
	layout?: 'horizontal' | 'vertical'
	/** 图标、内容、操作与箭头的垂直对齐。 */
	align?: 'center' | 'top'
	/** 显示操作指示箭头。 */
	arrow?: boolean
	/** 箭头方向，默认向右。 */
	arrowDirection?: 'right' | 'left' | 'up' | 'down'
	/** 禁止整行点击和按压，插槽控件的业务状态由调用方管理。 */
	disabled?: boolean
	/** 按压反馈默认开启。整行由 mio-popover-trigger 包裹时默认交给触发器。关闭后仍可点击。 */
	hover?: boolean
	/** 必要动效下保留即时按压底色。 */
	motion?: MioGlobalConfig['motion']
	/** 展开 #expand 插槽，默认收起。点击和展开状态由调用方管理。 */
	expanded?: boolean
	/** 行顶分隔线。组内首行默认隐藏，其他行默认开启。 */
	divider?: boolean
	/** 分隔线左端距行左侧的距离（px），默认与标题对齐。 */
	dividerInset?: number
}

export interface ListItemConfig extends Pick<MioGlobalConfig, 'motion'>,
	Pick<MioListItemProps, 'hover' | 'divider' | 'dividerInset'> {}
