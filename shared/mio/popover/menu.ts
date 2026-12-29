import { computed, inject } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { MioMenuProps } from '@/components/mio-menu/types'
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

// 只在打开分支时提交当前入口。数据由菜单持有，面板负责摆放和返回。
export const POPOVER_MENU_KEY = 'mio-popover-menu'

export type MenuBranch<T> = {
	/** 子面板与根菜单平级挂载，沿用入口所在作用域的揭示设置。 */
	presentation?: ComputedRef<Pick<MioMenuProps, 'motion' | 'reveal'>>
	/** 原列表包含滚动偏移，定位时只需量一次。 */
	element(): UniElement | null
	/** 按稳定标识重新取得当前入口，入口失效时撤销后续层级。 */
	entry(): { option: T, top: number } | null
	/** 在给定可用宽度下计算子列表实际高度。 */
	height(option: T, width: number): number
	/** 叶子事件只交给创建根菜单的页面。 */
	select(option: T): void
	/** 宿主确认面板入栈后，由根菜单通知页面。 */
	expand(option: T): void
}

/** 面板向下伸展不改变已有行的坐标，触摸定位只依赖原点、列宽和滚动模式。 */
export type MenuPanelGeometry = Pick<Bounds, 'left' | 'top' | 'width'> & { scrollable: boolean }

export type PopoverMenuHost<T> = {
	/** 弹层退场完成后，插槽可能还没有卸载，停止求值业务选项。 */
	rendered: ComputedRef<boolean>
	/** 面板退场时保留当前行，重新打开后再接收新的选项。 */
	leaving?: ComputedRef<boolean>
	/** 窗口变化后，根列表需要按实际宽度重新换行。 */
	widthLimit?: Readonly<Ref<number | null>>
	/** 子层使用面板已知的宽度，根层按实际列表宽度排版。 */
	width?: ComputedRef<number>
	/** 子面板没有内容量测，列表把过渡中的实际高度交给定位层。 */
	listHeight?: Ref<number | null>
	/** 展开后列表的可见高度，不含返回行、描边和外层留白。 */
	visibleMenuHeight?(from: number, to: number): number | undefined
	/** 根面板根据列表高度同步移动锚点附近的外框，传 null 表示中断。 */
	resizeMenu?(from: number, to: number): ((height: number | null) => void) | undefined
	/** 仅面板触区或滚动权限变化时更新，勾选与文案更新仍可继续滑选。 */
	geometry?: ComputedRef<MenuPanelGeometry | null>
	/** 根列表出现子菜单时，选择弹出方向和预览位置都要给子层留空间。 */
	reserve?(): () => void
	/** 注册当前展开的分支。 */
	open(branch: MenuBranch<T>): void
	/** 子层先回传根菜单，再按选项决定是否关闭。 */
	choose(option: T, notify: (option: T) => void): void
}
