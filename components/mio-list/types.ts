import type { StyleValue } from 'vue'

export type MioListVariant = 'card' | 'plain' | 'transparent'
export type MioListKey = string | number

export interface MioListProps<T = unknown> {
	/** 作用于内容外壳，组标题与组底说明在外壳之外。 */
	rootClass?: string
	/** 内容外壳的内联样式，虚拟模式可在这里指定视口高度。 */
	rootStyle?: StyleValue
	/** 组标题，支持 #title 替换。 */
	title?: string
	/** 组底说明，支持 #footer 替换。 */
	footer?: string
	/** 圆角卡片、直角平铺或透明容器。 */
	variant?: MioListVariant
	/** 默认允许内容越出分组边界，传 false 时裁切。虚拟列表仍受滚动视口限制。 */
	overflowVisible?: boolean
	/** 不传时使用默认插槽，传入数组后按数据逐行调用 #item。 */
	items?: readonly T[]
	/** 唯一标识字段或取值函数。默认读取 id，其次 key。 */
	itemKey?: string | ((item: T, index: number) => MioListKey)
	/** App 和 Web 虚拟列表按布局选择复用类型，默认 0。仅用于取值。 */
	itemType?: (item: T, index: number) => number
	/** 数据模式下开启动态高度虚拟滚动，需要有界的视口。 */
	virtual?: boolean
	/** 虚拟列表换源后重置滚动位置和请求状态。 */
	sourceKey?: MioListKey
	/** 虚拟列表下拉刷新，拒绝表示本次刷新失败。 */
	refresh?: () => Promise<void>
	/** 暂时关闭虚拟列表下拉刷新。 */
	refresherEnabled?: boolean
	/** 虚拟列表触底和主动加载时请求下一页。 */
	loadMore?: () => Promise<void>
	/** 还有下一页，默认开启。 */
	hasMore?: boolean
	/** 虚拟列表的触底预加载距离（px）。 */
	lowerThreshold?: number
	/** 虚拟列表的滚动条，默认显示。 */
	showScrollbar?: boolean
	/** 虚拟列表的纵向滚动位置（px）。 */
	scrollTop?: number
}

export type ListConfig = Pick<MioListProps, 'variant' | 'overflowVisible'>

export interface MioListItemSlot<T = unknown> {
	/** 当前数据项。 */
	item: T
	/** 原数组下标。 */
	index: number
}

export interface MioListExpose {
	/** 定位到指定下标。普通模式或下标无效时返回 false。 */
	scrollToIndex(index: number): boolean
	/** 按 itemKey 定位到对应行。 */
	scrollToKey(key: MioListKey): boolean
}
