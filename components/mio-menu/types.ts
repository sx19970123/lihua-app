import type { StyleValue } from 'vue'
import type { MioCollapseProps } from '@/components/mio-collapse/types'
import type { IconName } from '@/components/mio-icon/types'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion } from '../../shared/mio/config/types/base'

export type MenuConfig = Pick<MioGlobalConfig, 'motion'>

/** 同层加载行被实际选项替换时的下滑揭示，子菜单沿用根菜单设置。 */
export type MioMenuReveal = Pick<MioCollapseProps, 'duration' | 'stiffness' | 'damping' | 'velocity'>

export interface MioMenuOption {
	/** 同一层（含各组）内唯一的稳定标识。 */
	key: string | number
	/** 选项文案，纯图标项选中时为空字符串。 */
	label: string
	/** 选项图标。 */
	icon?: IconName
	/** 外部控制选中状态。横排逐项显示圆角底色，纵排显示对勾。 */
	checked?: boolean
	/** 禁用项不高亮，也不能选中。 */
	disabled?: boolean
	/** 自绘加载行左侧转圈，右侧默认显示「正在加载…」，可用 label 替换。不能选中或展开。 */
	loading?: boolean
	/** 使用危险操作的文字和图标颜色。 */
	danger?: boolean
	/** 在此项下方分隔下一组。 */
	divider?: boolean
	/** 叶子选中后默认关闭所在弹层，连续勾选时设为 false。 */
	closeOnSelect?: boolean
	/** 有可展示内容时显示展开箭头，进入子菜单不触发 select。 */
	children?: MioMenuOptions
}

/** 横排快捷操作仅支持叶子，省略文案时需提供图标。 */
export type MioMenuShortcut = Omit<MioMenuOption, 'children' | 'divider' | 'label' | 'loading'> &
	({ label: string } | { label?: string, icon: IconName }) & { children?: never, loading?: never }

/** 只有加载占位可以省略纵向文案，select 和 expand 收到的选项仍有完整的 label。 */
export type MioMenuEntry = MioMenuOption | { key: string | number, loading: true, label?: string, divider?: boolean }

/** 显式组之间自动分隔，省略方向的组纵向排列。 */
export type MioMenuGroup =
	| { direction?: 'vertical', options: MioMenuEntry[] }
	| { direction: 'horizontal', options: MioMenuShortcut[] }

export type MioMenuOptions = (MioMenuEntry | MioMenuGroup)[]

export interface MioMenuProps {
	/** 普通选项与横向、纵向分组可混排。 */
	options: MioMenuOptions
	/** 异步加载结束后的揭示时长和弹簧参数。 */
	reveal?: MioMenuReveal
	/** 仅必要动效时直接显示加载结果。 */
	motion?: MioMotion
	/** 菜单外壳的类名。 */
	rootClass?: string
	/** 菜单外壳的内联样式。 */
	rootStyle?: StyleValue
}
