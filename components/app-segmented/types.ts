export type SegmentedOption = {
	label : string
	value : string
	disabled ?: boolean
	// uni-icons 字形名（或用 #icon 插槽）
	icon ?: string
}

// 选项归一后的形态（icon 空串=无图标）
export type SegItem = { label : string, value : string, disabled : boolean, icon : string }
