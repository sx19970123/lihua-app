import type { StyleValue } from 'vue'
import type { LoadMoreStatus } from '@/components/mio-load-more/types'

export interface MioRefreshScrollProps {
	// 根样式作用于最外层的滚动窗口。
	rootClass?: string
	rootStyle?: StyleValue
	// 数据源身份。切换时重置刷新及分页状态，调用方仍需隔离旧数据写入。
	sourceKey?: string | number
	// 下拉刷新请求，拒绝时显示刷新失败。
	refresh: () => Promise<void>
	// 请求下一页，省略时隐藏分页器。
	loadMore?: () => Promise<void>
	// 是否还可继续加载。
	hasMore?: boolean
	// 下拉触发刷新的距离，单位 px。
	refreshThreshold?: number
	// 刷新提示区高度，单位 px。
	refreshHeaderHeight?: number
	// 触发下一页时距底部的距离，单位 px。
	lowerThreshold?: number
	// 在列表末尾预留底部安全区。
	safeAreaBottom?: boolean
	// 允许滚动容器在边界回弹。
	bounces?: boolean
}

export type MioRefreshResult = 'success' | 'error'

export type MioRefreshPullSlot = {
	// 下拉位移，单位 px。
	distance: number
	// 当前下拉进度，范围 0 到 1。
	progress: number
}

export type MioRefreshFooterSlot = {
	status: LoadMoreStatus
	// 主动请求下一页。
	loadMore: () => Promise<void>
	// 仅在加载失败时重试。
	retry: () => void
}
