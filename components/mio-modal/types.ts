import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { BackBehavior } from '@/utils/mio/components/overlay-layer'
import type { GlassOptions } from '@/utils/mio/components/glass'

export type ModalConfirmVariant = 'primary' | 'danger'
export type ModalButtonLayout = 'horizontal' | 'vertical' | 'auto'
export type ModalAction = 'confirm' | 'cancel'
export type ModalResult = { action: ModalAction }

export interface ModalOptions {
	/** 面板外壳的附加类名。 */
	rootClass?: string
	/** 面板外壳的附加样式。 */
	rootStyle?: StyleValue
	/** 标题，标题插槽优先。 */
	title?: string
	/** 正文，默认插槽优先。 */
	content?: string
	/** 确认按钮文案，默认“确定”。 */
	confirmText?: string
	/** 取消按钮文案，默认“取消”。 */
	cancelText?: string
	/** 是否显示取消按钮，默认显示。 */
	showCancel?: boolean
	/** 默认 auto，双按钮横排空间不足、文案超过 6 个全角字符或含换行时竖排。 */
	buttonLayout?: ModalButtonLayout
	/** 交换两个按钮的位置。默认横排确认在右，竖排确认在上。 */
	reverseButtons?: boolean
	/** 确认按钮配色，默认 primary。 */
	confirmVariant?: ModalConfirmVariant
	/** 面板与遮罩的动效偏好。 */
	motion?: MioMotion
	/** 玻璃背景与内置按钮均保留交互反馈。 */
	glass?: GlassOptions
	/** 系统返回时拦截、取消或允许离页，默认拦截。 */
	backBehavior?: BackBehavior
	/** 点击遮罩是否取消，默认关闭此行为。 */
	closeOnOverlay?: boolean
	/** 目标宽度，单位 px，受当前窗口的安全区和左右留白限制。 */
	width?: number
}

export interface ModalConfig extends
	Pick<MioGlobalConfig, 'motion'>,
	Pick<ModalOptions, 'buttonLayout' | 'reverseButtons' | 'confirmVariant'> {}

export interface ModalProps extends ModalOptions {
	/** 控制弹窗显示，支持 v-model:visible。 */
	visible?: boolean
	/** 加载期间拦截确认、取消和返回。 */
	confirmLoading?: boolean
}

export interface ModalShowOptions extends ModalOptions {
	/** 返回 false 或抛错时保留弹窗。等待期间可用同页 Modal.show 发起二次确认。 */
	onConfirm?: () => boolean | void | Promise<boolean | void>
}
