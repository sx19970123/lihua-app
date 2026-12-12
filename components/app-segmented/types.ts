import type { StyleValue } from 'vue'

export type SegmentedOption = {
	label : string
	value : string
	disabled ?: boolean
	// uni-icons 字形名（或用 #icon 插槽）
	icon ?: string
}

// 选项归一后的形态（icon 空串=无图标）
export type SegItem = { label : string, value : string, disabled : boolean, icon : string }

export interface SegmentedProps {
	/** 普通和系统分段器共用的外壳。 */
	rootClass?: string
	rootStyle?: StyleValue
	/** 字符串同时作为值和标签。对象可单项禁用或带图标，空标签用于纯图标段。 */
	options: (string | SegmentedOption)[]
	modelValue?: string
	/** 普通分段器的尺寸，默认 default。系统分段器使用固有尺寸。 */
	size?: 'small' | 'default' | 'large'
	/** 普通分段器的胶囊形状。纵向时仅适用于 block=false 的纯图标组。 */
	shape?: 'default' | 'round'
	/** 纵向排列并沿上下方向拖动，默认横向。 */
	vertical?: boolean
	/** 全局禁用。 */
	disabled?: boolean
	/** 默认铺满父容器宽度，关闭后按内容定宽并靠左。 */
	block?: boolean
	/** 普通分段器的按压高亮，默认开启。 */
	hover?: boolean
	/** iOS 26+ 横向文字选项可使用系统分段器。纵向、图标和图标插槽使用普通实现。 */
	useNative?: boolean
}

export type SegmentedEmit = {
	(e: 'update:modelValue', value: string): void
	(e: 'change', value: string): void
}
