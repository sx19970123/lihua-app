import type { StyleValue } from 'vue'
import type { AvatarProps, AvatarSize } from '@/components/mio-avatar/types'
import type { MioPopoverProps } from '@/components/mio-popover/types'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

/** 面板外观可调整，定位、开合及当前成员由头像组维护。 */
export type AvatarGroupPopoverProps = Pick<MioPopoverProps, 'contentWidth' | 'rootClass' | 'rootStyle'>
	& Pick<MioPopoverProps, 'glass'>

/** 组内可统一设置的头像外观。 */
export type AvatarGroupDefaults = Pick<AvatarProps, 'shape' | 'radius' | 'borderWidth' | 'borderColor'>

/** key 贯穿增删与重排，label 独立于头像内部的缩写和截断。 */
export interface AvatarGroupItem extends Pick<AvatarProps, 'src' | 'text' | 'icon' | 'background' | 'color' | 'maxLength'> {
	key: string | number
	label?: string
}

export interface AvatarGroupProps {
	/** 默认插槽与数据模式共同的整组外壳类名。 */
	rootClass?: string
	/** 整组外壳的内联样式。 */
	rootStyle?: StyleValue
	/** 省略时使用默认插槽。传入空数组时清空数据。 */
	items?: AvatarGroupItem[]
	/** 默认 64px。可展开堆叠组未指定尺寸和间距时按首屏可用宽度适配。 */
	size?: AvatarSize
	avatarProps?: AvatarGroupDefaults
	mode?: 'stack' | 'grid'
	/** 折叠时负数重叠，非负数间隔。单位 px。 */
	gap?: number
	stackOrder?: 'left' | 'right'
	columns?: number
	/** 总位置上限，包含溢出项。 */
	max?: number
	/** 点击计数项请求展开。横滚时收拢入口保持原位，仅在越过队尾时轻微跟随。 */
	expandable?: boolean
	/** 省略时组内管理展开和收拢。 */
	expanded?: boolean
	/** 折叠时按住滑动查看成员，展开后横滑用于滚动。 */
	focusOnPress?: boolean
	/** 显式 click 只在点按时打开名片或切换昵称。省略时 detail 与 focusOnPress 可同时支持点击和滑看。 */
	previewTrigger?: 'press' | 'click'
	/** 只在提供 detail 插槽并使用 click 时创建共享面板。 */
	popoverProps?: AvatarGroupPopoverProps
}

export interface AvatarGroupConfig extends
	Pick<MioGlobalConfig, 'motion'>,
	Pick<AvatarGroupProps, 'size' | 'gap' | 'stackOrder' | 'avatarProps'> {}

export interface AvatarGroupExpose {
	/** 宿主布局改变后重新量取可用宽度并更新昵称和名片位置。 */
	refresh(): Promise<void>
}

export interface AvatarGroupMember {
	item: AvatarGroupItem
	key: string | number
	/** 原数组索引。 */
	index: number
}
export interface AvatarGroupOverflow {
	count: number
	total: number
}
export interface AvatarGroupItemSlot {
	item: AvatarGroupItem
	index: number
	size: number
	focused: boolean
	/** 当前成员是否正在显示详情。 */
	selected: boolean
}
/** 点击成员后的弹层内容。关闭只收起详情，成员数据由调用方维护。 */
export interface AvatarGroupDetailSlot {
	item: AvatarGroupItem
	index: number
	close(): void
}
export interface AvatarGroupTipSlot {
	item: AvatarGroupItem
	index: number
	label: string
}
export interface AvatarGroupOverflowSlot extends AvatarGroupOverflow {
	size: number
}
