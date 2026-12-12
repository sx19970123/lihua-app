import type { StyleValue } from 'vue'
import type { BackBehavior } from '@/utils/mio/components/back-manager'
// @mio:standard
import type { GlassOptions } from '@/utils/mio/components/glass'
// @mio:end

export type ModalConfirmVariant = 'primary' | 'danger'
export type ModalButtonLayout = 'horizontal' | 'vertical' | 'auto'
export type ModalAction = 'confirm' | 'cancel'
export type ModalResult = { action: ModalAction }

export interface ModalOptions {
	rootClass?: string
	rootStyle?: StyleValue
	title?: string
	content?: string
	confirmText?: string
	cancelText?: string
	showCancel?: boolean
	/** 默认 auto，在任一按钮文案超过 6 个全角字符的估算长度或含换行时竖排。 */
	buttonLayout?: ModalButtonLayout
	reverseButtons?: boolean
	confirmVariant?: ModalConfirmVariant
	// @mio:standard
	/** 玻璃背景与内置按钮均保留交互反馈。 */
	glass?: GlassOptions
	// @mio:end
	backBehavior?: BackBehavior
	closeOnOverlay?: boolean
	/** 目标宽度，单位 px，受当前窗口的安全区和左右留白限制。 */
	width?: number
}

export interface ModalProps extends ModalOptions {
	visible?: boolean
	confirmLoading?: boolean
}

export interface ModalShowOptions extends ModalOptions {
	/** 返回 false 或抛错时保留弹窗。调用方可以在抛错前展示错误信息。 */
	onConfirm?: () => boolean | void | Promise<boolean | void>
}
