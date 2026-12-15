import { computed, type ComputedRef } from 'vue'
import { iconLeadingBlank } from '@/components/mio-icon/index'
import { pillBalancedTextInset, pillIconInset, pillTextInset } from '@/utils/mio/components/pill-layout'
import {
	MIO_ICON_SIZE, MIO_LEADING_SM, MIO_LEADING_BASE, MIO_LEADING_LG, MIO_TEXT_SM, MIO_TEXT_BASE, MIO_TEXT_LG,
	MIO_CONTROL_PAD_Y_SM, MIO_CONTROL_PAD_Y, MIO_CONTROL_PAD_Y_LG
} from '@/utils/mio/tokens'
import type { ButtonProps } from '../types'

// 按字号、行高和图标字形估算对称内距。自定义插槽沿用模板的常规内距。
export function useButtonLayout(props: Readonly<ButtonProps>, contentOnly: () => boolean,
	labelText: ComputedRef<string>, foreground: ComputedRef<string>) {
	const iconSize = computed(() => MIO_ICON_SIZE[props.size ?? 'default'] ?? MIO_ICON_SIZE.default)
	const labelClass = computed(() => props.size === 'small' ? 'mio-t-sm' : props.size === 'large' ? 'mio-t-lg' : 'mio-t-base')
	const opticalLayout = computed(() => !!props.opticalAlignment && !props.block && !contentOnly())
	const iconLineClass = computed(() => 'mio-button-icon-line' + (props.size === 'default' ? '' : '-' + props.size))
	const iconWidth = computed(() => 'width:' + iconSize.value + 'px')
	const iconOnlyClass = computed(() => 'mio-button-icon-only mio-button-icon-' + props.size)
	// 冷却文案与胶囊内距共用按钮的文字尺度。
	const metrics = computed(() => {
		const small = props.size === 'small'
		const large = props.size === 'large'
		return {
			fontSize: small ? MIO_TEXT_SM : large ? MIO_TEXT_LG : MIO_TEXT_BASE,
			line: small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE,
			pad: small ? MIO_CONTROL_PAD_Y_SM : large ? MIO_CONTROL_PAD_Y_LG : MIO_CONTROL_PAD_Y
		}
	})
	const countStyle = computed(() => ({
		fontSize: metrics.value.fontSize + 'px',
		lineHeight: metrics.value.line + 'px',
		color: foreground.value
	}))
	const pillStyle = computed(() => {
		const text = labelText.value
		const icon = props.icon ?? ''
		if (!opticalLayout.value || (!text && !icon && !props.loading)) return ''
		const { line, pad, fontSize } = metrics.value
		const border = 1
		const height = line + 2 * (pad + border)
		const iconInset = pillIconInset(height, iconSize.value)
		const leadingTextInset = pillTextInset(height, text, fontSize, false)
		const trailingTextInset = icon === ''
			? pillTextInset(height, text, fontSize, true)
			: pillBalancedTextInset(iconInset, iconLeadingBlank(icon, iconSize.value), text, fontSize)
		const leftInset = text && !icon ? leadingTextInset : iconInset
		const rightInset = text ? trailingTextInset : iconInset
		return 'padding-left:' + (leftInset - 1) + 'px;padding-right:' + (rightInset - 1) + 'px;min-width:' + height + 'px'
	})
	return { iconSize, labelClass, opticalLayout, iconLineClass, iconWidth, iconOnlyClass, pillStyle, countStyle }
}
