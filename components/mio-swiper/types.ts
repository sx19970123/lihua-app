import type { StyleValue } from 'vue'
import type { MioPagerLink } from '@/shared/mio/pager-link'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion, MioFrameRate } from '../../shared/mio/config/types/base'

export type MioSwiperEffect = 'slide' | 'fade' | 'wipe' | 'stack'
export type MioSwiperIndicator = 'none' | 'dots' | 'line' | 'number'

export type MioSwiperIndicatorPosition = 'top' | 'bottom' | 'left' | 'right'

export interface MioSwiperSlot {
	/** 当前内容对应的逻辑页号。 */
	index: number
	/** 从 0 开始的可复用页位，翻页后同一位置可承载不同内容。 */
	position: number
	/** 是否为当前选中的页。 */
	active: boolean
}

export interface MioSwiperOverlaySlot {
	/** 选中的逻辑页号。 */
	index: number
	/** 总页数。 */
	count: number
}

export interface MioSwiperIndicatorSlot extends MioSwiperOverlaySlot {
	/** 从 1 开始的展示序号。 */
	current: number
	/** 按逻辑页号定位，第二个参数为 false 时跳过过渡。 */
	goTo: (index: number, animated?: boolean) => void
}

export interface MioSwiperDragEnd {
	/** 本次拖动开始时的逻辑页号。 */
	index: number
	/** 系统取消、外部接管或组件停用。 */
	cancelled: boolean
}

export interface MioSwiperProps {
	/** 当前逻辑页，绑定后由调用方确认翻页。 */
	modelValue?: number
	/** 与标题栏共用的动画连接，不改变选中值和事件。 */
	pager?: MioPagerLink
	/** 数量模式从 0 编号，优先于 min 和 max。0 时只显示 empty。 */
	count?: number
	/** 页序或内容身份整体更换时改变此值，结束旧手势和过渡，直接定位当前页。 */
	resetKey?: string | number
	/** 区间模式的起始页，默认 0。 */
	min?: number
	/** 最后一页，含边界。与 count 二选一。 */
	max?: number
	/** 内容区高度，单位 px。100% 需要父级有明确高度。 */
	height?: number | '100%'
	/** 按页面可用窗口高度展示，优先于 height。 */
	fullscreen?: boolean
	/** 纵向翻页，默认横向。 */
	vertical?: boolean
	/** 允许从末页翻到首页，默认关闭。 */
	circular?: boolean
	/** 允许非循环画面回弹和内置指示器首尾形变，默认开启。 */
	bounce?: boolean
	/** 平移时两页之间的间隔，单位 px。静止时页面仍铺满窗口。 */
	pageGap?: number
	/** 允许手势翻页，关闭后仍可修改当前页。 */
	swipeable?: boolean
	/** 相邻页动画时长，单位 ms，默认 260，0 时直接落位。 */
	duration?: number
	/** 整页过渡，默认平移。平移时可用 Layer 叠加视差。 */
	effect?: MioSwiperEffect
	/** 落稳后自动前进，非循环到末页停止。 */
	autoplay?: boolean
	/** 自动播放的停留时长，单位 ms，默认 3000。 */
	interval?: number
	/** 暂停自动播放，恢复后重新计时。 */
	paused?: boolean
	/** 内置指示器，默认隐藏。指示器插槽优先。 */
	indicator?: MioSwiperIndicator
	/** 上下横排，左右竖排。省略时点线在底部，数字在右下角。 */
	indicatorPosition?: MioSwiperIndicatorPosition
	/** 允许按住内置指示器快速选页，默认开启。关闭 swipeable 后一并停用。 */
	indicatorDraggable?: boolean
	/** 拖动内置指示器时，每切换一个预览页轻震一次，默认开启。 */
	haptic?: boolean
	/** 仅必要动效时保留跟手和平移，省去图层特效。 */
	motion?: MioMotion
	/** 原生 Motion 场景的刷新率偏好。 */
	frameRate?: MioFrameRate
	/** 最外层可见容器的类名。 */
	rootClass?: string
	/** 最外层可见容器的样式。 */
	rootStyle?: StyleValue
}

export interface MioSwiperExpose {
	/** 请求上一页。 */
	prev: () => void
	/** 请求下一页。 */
	next: () => void
	/** 定位到指定页，越界取最近合法页。 */
	goTo: MioSwiperIndicatorSlot['goTo']
	/** 在容器恢复显示或外层布局改变后重新量测。 */
	refresh: () => void
}

/** 页码、布局和播放策略由各实例决定。 */
export type SwiperConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate' | 'haptic'> & Pick<MioSwiperProps, 'bounce' | 'indicatorDraggable'>
