import type { StyleValue } from 'vue'
import type { LoadMoreStatus } from '@/components/mio-load-more/types'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

// 默认是纵向滚动容器，父容器需提供可用高度。refresh 和 load-more 可单独使用，也可同时传入。
// 放入 mio-sheet 的 #body 插槽即可自动交接手势，无需手动绑定滚动边界或补 lift 留白。
export interface MioRefreshScrollProps {
	// 最外层滚动窗口的附加类名。
	rootClass?: string
	// 最外层滚动窗口的附加样式。
	rootStyle?: StyleValue
	// 换源时重置刷新和分页，未指定滚动位置或锚点时回到顶部。调用方仍需隔离旧数据写入。
	sourceKey?: string | number
	// 下拉刷新请求，省略时不启用刷新；请求拒绝时显示刷新失败。
	refresh?: () => Promise<void>
	// 传入 refresh 后默认开启，顶部下拉优先刷新，仍可拖动抽屉头部收起。
	// 关闭时清除刷新提示并忽略未完成的刷新结果，下一次顶部下拉可交给抽屉。
	refresherEnabled?: boolean
	// 请求下一页，省略时隐藏分页器。
	loadMore?: () => Promise<void>
	// 分页默认还有下一页。最后一页设为 false，停止加载更多。
	hasMore?: boolean
	// 下拉触发刷新的距离，单位 px，默认 80。
	refreshThreshold?: number
	// 刷新提示区高度，单位 px，默认 56，至少保留一行文字。
	refreshHeaderHeight?: number
	// 默认箭头跟手旋转，essential 仅在达到阈值时翻转。
	motion?: MioMotion
	// 每次下拉首次达到刷新阈值时轻震，默认开启。
	haptic?: boolean
	// 距底部多少 px 时触发 scrolltolower 和预加载。判断是否真正到底请监听 bottom-change。
	lowerThreshold?: number
	// 距顶部多少 px 时触发 scrolltoupper。
	upperThreshold?: number
	// 纵向滚动位置，单位 px。
	scrollTop?: number
	// 滚动到指定子元素的 id。
	scrollIntoView?: string
	// 通过属性改变位置时使用动画。
	scrollWithAnimation?: boolean
	// 显示原生滚动条，默认开启。
	showScrollbar?: boolean
	// 在列表末尾预留底部安全区。
	safeAreaBottom?: boolean
	// 允许滚动容器在边界回弹。
	bounces?: boolean
}

export interface RefreshScrollConfig extends
	Pick<MioGlobalConfig, 'motion' | 'haptic'>,
	Pick<MioRefreshScrollProps, 'showScrollbar'> {}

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
