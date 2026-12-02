import type { GlassOptions } from '@/utils/components/glass'
import type { IconsType } from '@/uni_modules/uni-icons-x/components/uni-icons/icons'

export type ButtonSize = 'small' | 'default' | 'large'
export type ButtonType = 'primary' | 'default' | 'secondary' | 'dashed' | 'text' | 'link'
export type ButtonVariant = 'solid' | 'outlined' | 'dashed' | 'filled' | 'text' | 'link'
export type ButtonFormType = '' | 'submit' | 'reset'

export type ButtonGlassOptions = GlassOptions

export interface ButtonProps {
	text?: string
	type?: ButtonType
	/** 显式传入时覆盖 type 的外观预设。 */
	variant?: ButtonVariant
	/** 支持 primary、secondary、success、warning、danger、neutral 和动态色值。 */
	color?: string
	size?: ButtonSize
	round?: boolean
	block?: boolean
	icon?: IconsType | ''
	/** 纯图标或自定义内容插槽可用此属性提供原生按钮名称，默认使用 text。 */
	ariaLabel?: string
	loading?: boolean
	disabled?: boolean
	formType?: ButtonFormType
	/** 微信小程序原生按钮开放能力。 */
	openType?: string
	buttonId?: string
	lang?: 'en' | 'zh_CN' | 'zh_TW'
	sessionFrom?: string
	sendMessageTitle?: string
	sendMessagePath?: string
	sendMessageImg?: string
	showMessageCard?: boolean
	appParameter?: string
	groupId?: string
	guildId?: string
	publicId?: string
	phoneNumberNoQuotaToast?: boolean
	glass?: ButtonGlassOptions
}

export interface ButtonIconSlotProps {
	iconSize: number
	iconLineHeight: number
	color: string
}
