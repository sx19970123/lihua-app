// 行高用于计算六周网格及二级面板高度，选中项尺寸也用于计算跨列连接带。
export const CALENDAR_METRICS = {
	small: { row: 36, item: 32 },
	default: { row: 46, item: 38 },
	large: { row: 52, item: 42 }
} as const

export const CALENDAR_CHIP_WIDTH = '92%'
