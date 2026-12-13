import { computed, inject } from 'vue'
import type { ComputedRef } from 'vue'
import type { ElementBox as Bounds } from '@/utils/mio/components/measure'

// 菜单只依赖注入契约，单独使用时不加载预览动画和拖动实现。
export const POPOVER_SLIDE_KEY = 'mio-popover-slide'

export type Selection = {
	move(x: number, y: number): void
	leave(): void
	finish(): void
	cancel(): void
}
export type SlideTarget = {
	element(): UniElement | null
	layout: ComputedRef<object>
	begin(bounds: Bounds): Selection
}
export type BindPopoverSlide = (target: SlideTarget) => (() => void) | undefined

export const POPOVER_SCROLLABLE_KEY = 'mio-popover-scrollable'

/** 子组件跟随最近的弹出层，独立使用时没有外层滚动优先权。 */
export function usePopoverScrollable(): ComputedRef<boolean> {
	return inject<ComputedRef<boolean> | null>(POPOVER_SCROLLABLE_KEY, null) ?? computed(() => false)
}

export const POPOVER_INTERACTIVE_KEY = 'mio-popover-interactive'

/** 面板定位和缩放稳定后才接受选项手势，独立菜单始终可用。 */
export function usePopoverInteractive(): ComputedRef<boolean> {
	return inject<ComputedRef<boolean> | null>(POPOVER_INTERACTIVE_KEY, null) ?? computed(() => true)
}

// #ifdef MP-WEIXIN
export const POPOVER_REFRESH_KEY = 'mio-popover-refresh'
// #endif
