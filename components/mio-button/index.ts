import type { ButtonProps } from './types'

export { useButtonConfig } from './core/button-config'

/** 复合按钮与普通按钮共用完整名称，纯图标优先使用调用方提供的操作描述。 */
export function buttonName(props: Pick<ButtonProps, 'ariaLabel' | 'text' | 'icon'>, label = props.text) {
	return props.ariaLabel || label || props.icon || ''
}
