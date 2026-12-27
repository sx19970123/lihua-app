import { buttonName, type useButtonConfig } from '@/components/mio-button/index'
import { resolveNativeIcon } from '@/components/mio-icon/index'
import { resolveColors } from '@/utils/mio/components/color'
import {
	MIO_CONTROL_PAD_Y, MIO_CONTROL_PAD_Y_LG, MIO_CONTROL_PAD_Y_SM, MIO_GAP_XS, MIO_ICON_SIZE,
	MIO_LEADING_BASE, MIO_LEADING_LG, MIO_LEADING_SM, MIO_TEXT_BASE, MIO_TEXT_LG, MIO_TEXT_SM
} from '@/utils/mio/tokens'
import { buildNativeMenu } from '@/components/mio-menu/native'
import type { MioButtonMenuProps } from '../types'

/** 只将可交给系统控件的样式映射为原生配置，玻璃参数留给跨端回退。 */
function nativeButton(props: MioButtonMenuProps, config: ReturnType<typeof useButtonConfig>, dark: boolean, blocked: boolean) {
	const variant = props.variant ?? props.type ?? 'primary'
	if (variant === 'dashed' || variant === 'outlined' || variant === 'link') return null
	const appearance = variant === 'text' ? 'plain' : variant === 'solid' || variant === 'primary' ? 'prominent' : 'glass'
	const color = config.color.value ?? (appearance === 'glass' ? '' : 'primary')
	const tint = color ? resolveColors(color, dark)?.base : ''
	if (tint == null) return null
	const icon = resolveNativeIcon(props.icon)
	if (props.icon && !icon) return null
	const small = config.size.value === 'small'
	const large = config.size.value === 'large'
	const pad = small ? MIO_CONTROL_PAD_Y_SM : large ? MIO_CONTROL_PAD_Y_LG : MIO_CONTROL_PAD_Y
	const line = small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE
	return {
		title: props.text ?? '', icon, voice: buttonName(props), appearance, tint,
		round: config.round.value, disabled: blocked, loading: !!props.loading, height: line + 2 * (pad + 1),
		fontSize: small ? MIO_TEXT_SM : large ? MIO_TEXT_LG : MIO_TEXT_BASE,
		iconSize: small ? MIO_ICON_SIZE.small : large ? MIO_ICON_SIZE.large : MIO_ICON_SIZE.default, gap: MIO_GAP_XS
	}
}

/** 按钮外观和菜单树一起提交。 */
export function nativeMenu(props: MioButtonMenuProps, config: ReturnType<typeof useButtonConfig>, dark: boolean, blocked: boolean) {
	const button = nativeButton(props, config, dark, blocked)
	if (button == null) return null
	const menu = buildNativeMenu(props.menuOptions, { button })
	return menu == null ? null : { ...menu, height: button.height }
}
