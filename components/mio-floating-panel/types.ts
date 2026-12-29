import type { StyleValue } from 'vue'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { GlassOptions } from '@/utils/mio/components/glass'

export type MioFloatingPanelProps = {
	/** 面板外壳样式类。 */
	rootClass?: string
	/** 面板样式，布局和位移由组件维护。 */
	rootStyle?: StyleValue
	/** 收起时可见的总高度。默认 header 包含头部和底部安全区，0 完全隐藏，正数为 px。 */
	peekHeight?: 'header' | number
	/** 展开档位。0 为收起档，(0, 1] 为可用高度比例，更大为 px。默认 [0, 0.8]。 */
	anchors?: number[]
	/** 当前目标档位的原值。支持 v-model:anchor，初始默认收起。 */
	anchor?: number
	/** 头部把手或标题栏，默认 handle。 */
	head?: 'handle' | 'header'
	/** 标题栏默认文案。 */
	title?: string
	/** 允许用户拖动换档，默认开启。 */
	draggable?: boolean
	/** 正文到顶后可下拉换档，默认开启，刷新优先。 */
	dragFromContent?: boolean
	/** 省略时读取 mio-refresh-scroll 的顶部状态。 */
	bodyAtTop?: boolean | null
	/** 默认使用可滚动正文，固定内容可关闭。 */
	bodyScrollable?: boolean
	/** 必要动效保留跟手，换档和松手使用短缓动，不做越界拉伸。 */
	motion?: MioMotion
	/** 允许越过最高档上提并回弹，默认开启。 */
	liftEnabled?: boolean
	/** 默认关闭。开启后离开收起位即拦截背景操作，点击遮罩收起。 */
	overlay?: boolean
	/** 最高档的遮罩不透明度，范围 0～1，默认沿用 Mask。0 保留触摸拦截。 */
	overlayOpacity?: number
	/** 面板的非交互玻璃背景。 */
	glass?: GlassOptions
	/** 允许自定义玻璃操作溢出，省略时根据标题栏操作决定。 */
	allowGlassOverflow?: boolean | null
}

export type FloatingPanelConfig = Pick<MioGlobalConfig, 'motion'>

export type MioFloatingPanelEmit = {
	/** 目标换档时同步模型，拖动中不逐帧发送。 */
	(e: 'update:anchor', value: number): void
	/** 到达新档位时通知。中断、取消或回到原位不重复触发。 */
	(e: 'change', value: number): void
}

export type MioFloatingPanelExpose = {
	/** 展开到最低展开档。 */
	expand: () => void
	/** 回到 peekHeight 指定的收起位。 */
	collapse: () => void
	/** 停靠到指定档位，0 为收起。 */
	snapTo: (anchor: number) => void
}

export type MioFloatingPanelHeaderSlot = Pick<MioFloatingPanelExpose, 'expand' | 'collapse'> & {
	/** 当前目标档位。 */
	anchor: number
}
