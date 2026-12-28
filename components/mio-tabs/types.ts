import type { StyleValue } from 'vue'
import type { MioPagerLink } from '@/shared/mio/pager-link'
import type { GlassOptions } from '@/utils/mio/components/glass'
import type { MioMotion } from '../../shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export interface TabOption {
	/** 默认标题单行省略。自定义 item 插槽可自行排版。 */
	label: string
	/** 每项唯一且稳定，增删和重排时用它定位。 */
	value: string
	disabled?: boolean
}

export type TabsVariant = 'line' | 'pill' | 'text'
export type TabsEdgeFade = boolean | 'blur'

export interface MioTabsProps {
	/** 包含两侧插槽和滚动窗口的标签栏。 */
	rootClass?: string
	rootStyle?: StyleValue
	/** 标签按展示顺序排列。 */
	options: TabOption[]
	/** 已确认的标签值。缺失或单项禁用时由调用方决定是否改选。 */
	modelValue: string
	/** 与轮播共用的动画连接。按可用标签的顺序对应各页。 */
	pager?: MioPagerLink
	/** 有效页的连续位置，从零开始。传入有限数值时优先于 pager。 */
	progress?: number | null
	/** 选项未占满一行时居中。 */
	centered?: boolean
	/** 仅在可滚动的一侧渐隐。blur 在支持的 Web 浏览器中叠加渐进模糊。 */
	edgeFade?: TabsEdgeFade
	/** 指示器外观。 */
	variant?: TabsVariant
	/** 高亮主题色或十六进制色。 */
	activeColor?: string
	/** 整组禁止点选，保留横向浏览。 */
	disabled?: boolean
	/** 必要动效下直接定位，仍跟随轮播进度。 */
	motion?: MioMotion
	/** 胶囊的玻璃配置。 */
	glass?: GlassOptions
	/** 横条宽度及厚度，单位 px。 */
	indicatorWidth?: number
	indicatorHeight?: number
}

export interface MioTabsExpose {
	/** 容器恢复显示或自定义标题变宽后重新量测。 */
	refresh: () => void
}

export interface TabsConfig extends
	Pick<MioGlobalConfig, 'motion' | 'disabled'>,
	Pick<MioTabsProps, 'variant' | 'activeColor' | 'edgeFade'> {}

// 透明蒙版隔开标签与底图，缺少任一能力时保留普通渐隐。
export function supportsTabsEdgeBlur(): boolean {
	// #ifdef WEB
	if (typeof CSS === 'undefined' || !CSS.supports) return false
	const mask = 'linear-gradient(to right, transparent, black)'
	return (CSS.supports('mask-image', mask) || CSS.supports('-webkit-mask-image', mask))
		&& (CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)'))
	// #endif
	// #ifndef WEB
	return false
	// #endif
}

// 轮播页仅对应可选标签，顺序与标题栏一致。
export function enabledTabs(options: TabOption[]): TabOption[] {
	return options.filter(item => !item.disabled)
}
