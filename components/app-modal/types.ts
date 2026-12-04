import type { BackBehavior } from '@/utils/components/back-manager'
import type { GlassOptions } from '@/utils/components/glass'

export type ModalConfirmVariant = 'primary' | 'danger'
export type ModalAction = 'confirm' | 'cancel'
export type ModalResult = { action: ModalAction }

export interface ModalOptions {
	title?: string
	content?: string
	confirmText?: string
	cancelText?: string
	showCancel?: boolean
	buttonLayout?: 'horizontal' | 'vertical'
	reverseButtons?: boolean
	confirmVariant?: ModalConfirmVariant
	glass?: GlassOptions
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
