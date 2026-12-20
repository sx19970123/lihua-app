import { resolveNativeIcon } from '@/components/mio-icon/index'
import { resolveColors } from '@/utils/mio/components/color'
import {
	MIO_CONTROL_PAD_Y, MIO_CONTROL_PAD_Y_LG, MIO_CONTROL_PAD_Y_SM, MIO_GAP_SM, MIO_ICON_SIZE,
	MIO_LEADING_BASE, MIO_LEADING_LG, MIO_LEADING_SM, MIO_TEXT_BASE, MIO_TEXT_LG, MIO_TEXT_SM
} from '@/utils/mio/tokens'
import { buildNativeMenu } from '@/components/mio-menu/native'
import type { MioButtonMenuProps } from '../types'

/** 只将可交给系统控件的样式映射为原生配置，玻璃参数留给跨端回退。 */
function nativeButton(props: MioButtonMenuProps, dark: boolean, blocked: boolean) {
	const variant = props.variant ?? props.type ?? 'primary'
	if (variant === 'dashed' || variant === 'outlined' || variant === 'link') return null
	const appearance = variant === 'text' ? 'plain' : variant === 'solid' || variant === 'primary' ? 'prominent' : 'glass'
	const color = props.color ?? (appearance === 'glass' ? '' : 'primary')
	const tint = color ? resolveColors(color, dark)?.base : ''
	if (tint == null) return null
	const icon = resolveNativeIcon(props.icon)
	if (props.icon && !icon) return null
	const small = props.size === 'small'
	const large = props.size === 'large'
	const pad = small ? MIO_CONTROL_PAD_Y_SM : large ? MIO_CONTROL_PAD_Y_LG : MIO_CONTROL_PAD_Y
	const line = small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE
	return {
		title: props.text ?? '', icon, voice: props.ariaLabel || props.text || props.icon || '', appearance, tint,
		round: !!props.round, disabled: blocked, loading: !!props.loading, height: line + 2 * (pad + 1),
		fontSize: small ? MIO_TEXT_SM : large ? MIO_TEXT_LG : MIO_TEXT_BASE,
		iconSize: small ? MIO_ICON_SIZE.small : large ? MIO_ICON_SIZE.large : MIO_ICON_SIZE.default, gap: MIO_GAP_SM
	}
}

/** 按钮外观和菜单树一起提交。 */
export function nativeMenu(props: MioButtonMenuProps, dark: boolean, blocked: boolean) {
	const button = nativeButton(props, dark, blocked)
	if (button == null) return null
	const menu = buildNativeMenu(props.menuOptions, { button })
	return menu == null ? null : { ...menu, height: button.height }
}
