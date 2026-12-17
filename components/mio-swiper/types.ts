import type { StyleValue } from 'vue'

export interface MioSwiperSlot {
	/** 当前内容对应的逻辑页号。 */
	index: number
	/** 从 0 开始的可复用页位，翻页后同一位置可承载不同内容。 */
	position: number
	/** 是否为当前选中的页。 */
	active: boolean
}

export interface MioSwiperProps {
	/** 当前逻辑页，绑定后由调用方确认翻页。 */
	modelValue?: number
	/** 第一页和最后一页的编号，含边界。 */
	min?: number
	max: number
	/** 内容区高度，单位 px。 */
	height: number
	/** 允许手势翻页，关闭后仍可修改当前页。 */
	swipeable?: boolean
	/** 相邻页动画时长，单位 ms。 */
	duration?: number
	/** 两个样式入口作用于包围翻页区域的容器。 */
	rootClass?: string
	rootStyle?: StyleValue
}
