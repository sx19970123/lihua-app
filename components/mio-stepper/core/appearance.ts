import { computed } from 'vue'
import { darkPalette, lightPalette, readableColorOn, resolveColors, solidLabelColors, tintTextOn } from '@/utils/mio/components/color'
import { MIO_HIT_SIZE, MIO_ICON_SIZE, MIO_TEXT_SM, MIO_TEXT_BASE, MIO_TEXT_LG,
	MIO_LEADING_SM, MIO_LEADING_BASE, MIO_LEADING_LG } from '@/utils/mio/tokens'
import { MIO_DIGIT_WIDTH_EM } from '@/shared/mio/number-style'
import type { StepperProps } from '../types'
import type { useStepperModel } from './model'

const metrics = {
	small: { height: 28, font: MIO_TEXT_SM, line: MIO_LEADING_SM },
	default: { height: 32, font: MIO_TEXT_BASE, line: MIO_LEADING_BASE },
	large: { height: 36, font: MIO_TEXT_LG, line: MIO_LEADING_LG }
}

/** 将主题色一次解析为灰底图标、实底加号和淡底减号的前景与背景。 */
export function stepperColors(color: string, dark: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const custom = resolveColors(color, dark)
	const seed = custom?.base ? color : 'primary'
	const colors = custom?.base ? custom : resolveColors('primary', dark)!
	const solid = solidLabelColors(seed, colors, dark)
	const tint = tintTextOn(colors)
	return {
		palette, icon: readableColorOn(colors.base!, palette.secondaryBg, 3),
		plus: { icon: solid.text, fill: solid.background, pressed: readableColorOn(colors.press!, solid.text, 3) },
		minus: { icon: tint, fill: colors.tintBg!, pressed: readableColorOn(colors.tintBgHover!, tint, 3) }
	}
}

/** 按键可见高度独立于触区。共用同一档排版计算数字、单位和输入框宽度。 */
export function useStepperAppearance(props: StepperProps, theme: Readonly<{ isDark: boolean }>, model: ReturnType<typeof useStepperModel>) {
	const split = computed(() => props.variant === 'split')
	const pill = computed(() => props.variant === 'pill')
	const round = computed(() => pill.value && props.shape === 'round')
	const separate = computed(() => props.variant === 'collapsible')
	const size = computed(() => metrics[props.size ?? 'default'])
	const iconSize = computed(() => MIO_ICON_SIZE[props.size ?? 'default'])
	const colors = computed(() => stepperColors(props.color ?? 'primary', theme.isDark))
	const textStyle = computed(() => ({
		fontSize: size.value.font + 'px', lineHeight: size.value.line + 'px',
		color: props.disabled ? colors.value.palette.disabledColor : colors.value.palette.emphasisColor
	}))
	// 给常见的三位整数、非整步长和符号预留空间。超过预留位数时允许内容撑开。
	const digitStyle = computed(() => {
		const { min, max } = model.scale.value
		const reserved = Math.min(3, Math.trunc(Math.max(Math.abs(min), Math.abs(max))).toString().length)
		const actual = Math.trunc(Math.abs(model.value.value)).toString().length
		const fraction = Math.min(20, model.precision.value)
		const width = Math.max(reserved, actual) + (min < 0 ? 1 : 0) + (fraction ? fraction + 0.5 : 0)
		return { width: Math.ceil(width * MIO_DIGIT_WIDTH_EM * size.value.font) + 'px' }
	})
	const alignEnd = computed(() => split.value || !!props.unit)
	const inputStyle = computed(() => ({ ...textStyle.value, ...digitStyle.value, textAlign: alignEnd.value ? 'right' : 'center' }))
	const surface = computed(() => ({ height: size.value.height + 'px' }))
	const capsule = computed(() => ({
		...surface.value, top: (MIO_HIT_SIZE - size.value.height) / 2 + 'px',
		width: split.value ? 2 * MIO_HIT_SIZE + 'px' : '100%'
	}))

	/** 按键禁用态独立于整组，达到上限后仍可减少。 */
	function button(plus: boolean, limit: boolean, pressed: boolean) {
		const disabled = props.disabled || limit
		const { palette, icon, plus: add, minus: subtract } = colors.value
		const circle = plus ? add : subtract
		const fill = disabled ? palette.disabledShallowBg : pressed ? circle.pressed : circle.fill
		return {
			color: disabled ? palette.disabledColor : separate.value ? circle.icon : icon,
			style: separate.value ? { ...surface.value, width: size.value.height + 'px', backgroundColor: fill } : surface.value,
			highlight: pressed && !disabled && pill.value ? (theme.isDark ? 'mio-pressed-inset-dark' : 'mio-pressed-inset') : ''
		}
	}
	return { split, pill, round, separate, iconSize, textStyle, inputStyle, digitStyle, alignEnd, surface, capsule, button }
}
