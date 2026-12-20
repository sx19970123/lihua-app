import type { StyleValue } from 'vue'
import type { GlassOptions } from '@/utils/mio/components/glass'
import type { IconName } from '@/components/mio-icon/types'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type ButtonSize = MioSize
export type ButtonType = 'primary' | 'default' | 'secondary' | 'dashed' | 'text' | 'link'
export type ButtonVariant = 'solid' | 'outlined' | 'dashed' | 'filled' | 'text' | 'link'
export type ButtonFormType = '' | 'submit' | 'reset'

export interface ButtonCountdown {
	/** 下次允许点击的 Unix 毫秒时间戳。 */
	deadline: number
	/** 冷却期间的文案格式，默认显示剩余总秒数。 */
	format?: string
	/** 冷却倒计时使用等宽数字，包括小数秒。 */
	tabularDigits?: boolean
}

export type ButtonGlassOptions = GlassOptions

export interface ButtonProps {
	/** 应用到当前可见的按钮外壳。 */
	rootClass?: string
	/** 应用到当前可见的按钮外壳。 */
	rootStyle?: StyleValue
	/** 默认文字，内容插槽优先。 */
	text?: string
	/** 截止时间在未来时禁止点击，并在文案位置显示倒计时。 */
	countdown?: ButtonCountdown
	/** 按钮外观预设。 */
	type?: ButtonType
	/** 显式传入时覆盖 type 的外观预设。 */
	variant?: ButtonVariant
	/** 支持 primary、secondary、success、warning、danger、neutral 和动态色值。 */
	color?: string
	/** 按钮及内置图标尺寸档位。 */
	size?: ButtonSize
	/** 使用胶囊圆角。 */
	round?: boolean
	/** 按可见内容调整两侧内距，默认开启。 */
	opticalAlignment?: boolean
	/** 铺满容器宽度。 */
	block?: boolean
	/** 文字前的图标名称，可用 icon 插槽替换。 */
	icon?: IconName | ''
	/** 纯图标或自定义内容插槽可用此属性提供原生按钮名称，默认使用 text。 */
	ariaLabel?: string
	/** 显示加载指示器，阻止点击及表单操作。 */
	loading?: boolean
	/** 使用禁用外观并阻止交互。 */
	disabled?: boolean
	/** 点击时提交或重置所属表单。 */
	formType?: ButtonFormType
	/** 微信小程序原生按钮开放能力。 */
	openType?: string
	/** 微信原生按钮的 ID。 */
	buttonId?: string
	/** 微信授权信息的返回语言。 */
	lang?: 'en' | 'zh_CN' | 'zh_TW'
	/** 客服会话来源。 */
	sessionFrom?: string
	/** 客服会话卡片标题。 */
	sendMessageTitle?: string
	/** 客服会话卡片路径。 */
	sendMessagePath?: string
	/** 客服会话卡片图片。 */
	sendMessageImg?: string
	/** 客服会话是否显示消息卡片。 */
	showMessageCard?: boolean
	/** 打开应用时传入的参数。 */
	appParameter?: string
	/** 微信目标群标识。 */
	groupId?: string
	/** 微信目标公会标识。 */
	guildId?: string
	/** 微信目标公众号标识。 */
	publicId?: string
	/** 获取手机号额度用尽时是否显示提示。 */
	phoneNumberNoQuotaToast?: boolean
	/** 可选的 iOS 玻璃表面。 */
	glass?: ButtonGlassOptions
}

export interface ButtonConfig extends
	Pick<MioGlobalConfig, 'size' | 'round' | 'disabled'>,
	Pick<ButtonProps, 'opticalAlignment' | 'color'> {}

export interface ButtonIconSlotProps {
	iconSize: number
	iconLineHeight: number
	color: string
}
