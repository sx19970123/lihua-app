import { computed } from 'vue'
import { darkPalette, lightPalette, mix, readableColorOn, resolveColors, solidLabelColors, tintTextOn } from '@/utils/mio/components/color'
import { MIO_GAP_XS, MIO_HIT_SIZE, MIO_ICON_SIZE, MIO_TEXT_SM, MIO_TEXT_BASE, MIO_TEXT_LG,
	MIO_LEADING_SM, MIO_LEADING_BASE, MIO_LEADING_LG } from '@/utils/mio/tokens'
import { MIO_DIGIT_WIDTH_EM, MIO_SIGN_WIDTH_EM, MIO_POINT_WIDTH_EM } from '@/shared/mio/number-style'
import type { StepperProps } from '../types'
import type { useStepperModel } from './model'

const metrics = {
	small: { height: 28, roundHeight: 40, roundField: 56, font: MIO_TEXT_SM, line: MIO_LEADING_SM },
	default: { height: 32, roundHeight: 44, roundField: 64, font: MIO_TEXT_BASE, line: MIO_LEADING_BASE },
	large: { height: 36, roundHeight: 48, roundField: 72, font: MIO_TEXT_LG, line: MIO_LEADING_LG }
}

// 可编辑时预留五位数字和光标。长草稿最多扩到八位，之后交给输入框滚动。
const EDIT_DIGITS = 5
const DRAFT_DIGITS = 8

/** 胶囊的两键共用中性底色，只有显式传色时才为图标着色。 */
export function stepperColors(color: string, dark: boolean, round = false) {
	const palette = dark ? darkPalette : lightPalette
	const custom = resolveColors(color, dark)
	if (round) {
		const fill = dark ? mix(palette.floatingBg, palette.emphasisColor, 10) : palette.emphasisBg
		const pressed = palette.secondaryActiveBg
		const icon = custom?.base ? readableColorOn(readableColorOn(custom.base, fill, 3), pressed, 3) : palette.emphasisColor
		const key = { icon, fill, pressed }
		return { palette, icon, plus: key, minus: key }
	}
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
	const colors = computed(() => stepperColors(props.color ?? '', theme.isDark, round.value))
	const textStyle = computed(() => ({
		fontSize: size.value.font + 'px', lineHeight: size.value.line + 'px',
		color: props.disabled ? colors.value.palette.disabledColor : colors.value.palette.emphasisColor
	}))
	const inlineEdit = computed(() => split.value && model.canEdit.value)
	// 已确认的数字完整显示，编辑时按草稿扩展，避免上限较小时只留一两位。
	const digitWidth = computed(() => {
		const { min, max } = model.scale.value
		const reserved = Math.min(3, Math.trunc(Math.max(Math.abs(min), Math.abs(max))).toString().length)
		const actual = Math.trunc(Math.abs(model.value.value)).toString().length
		const fraction = Math.min(20, model.precision.value)
		const units = Math.max(reserved, actual) + (min < 0 ? 1 : 0) + (fraction ? fraction + 0.5 : 0)
		const draft = model.editing.value ? Math.min(DRAFT_DIGITS, model.draft.value.length) : 0
		const width = props.editable ? Math.max(EDIT_DIGITS, units, draft) : units
		const caret = props.editable ? MIO_GAP_XS : 0
		return Math.ceil(width * MIO_DIGIT_WIDTH_EM * size.value.font) + caret
	})
	// 一体式把数字左侧多余的留白分一半给单位右侧，按键和中段总宽保持不变。
	const unitInset = computed(() => {
		if (!pill.value || !props.unit) return 0
		const text = model.editing.value ? model.draft.value : model.valueText.value
		const point = text.includes('.') ? 1 : 0
		const sign = text.startsWith('-') || text.startsWith('+') ? 1 : 0
		const em = (text.length - sign - point) * MIO_DIGIT_WIDTH_EM + sign * MIO_SIGN_WIDTH_EM + point * MIO_POINT_WIDTH_EM
		const occupied = Math.ceil(em * size.value.font)
		return Math.max(0, (digitWidth.value - occupied) / 2)
	})
	const unitStyle = computed(() => ({
		...textStyle.value, marginRight: unitInset.value + 'px',
		marginLeft: round.value && props.unit === '%' ? '0px' : MIO_GAP_XS + 'px'
	}))
	const digitStyle = computed(() => ({ width: digitWidth.value - unitInset.value + 'px' }))
	// 给笔形提示留出位置，聚焦时保持原宽，数字和单位始终贴右对齐。
	const numberStyle = computed(() => split.value && props.editable
		? { width: digitWidth.value + MIO_ICON_SIZE.small + MIO_GAP_XS + 'px' } : {})
	const hintColor = computed(() => colors.value.palette.tertiaryColor)
	const focusStyle = computed(() => ({ ...digitStyle.value, backgroundColor: textStyle.value.color }))
	const alignEnd = computed(() => split.value || !!props.unit)
	const inputStyle = computed(() => ({ ...textStyle.value, ...digitStyle.value, textAlign: alignEnd.value ? 'right' : 'center' }))
	const surface = computed(() => ({ height: size.value.height + 'px' }))
	// 小号保留完整触区，胶囊四边等量内缩，端弧圆心始终落在按键中心。
	const hit = computed(() => round.value ? Math.max(MIO_HIT_SIZE, size.value.roundHeight) : MIO_HIT_SIZE)
	const hitStyle = computed(() => ({ width: hit.value + 'px', height: hit.value + 'px' }))
	const fieldStyle = computed(() => ({
		minWidth: (round.value && !props.unit ? size.value.roundField : MIO_HIT_SIZE) + 'px', height: hit.value + 'px'
	}))
	const capsule = computed(() => {
		if (!round.value) return {
			...surface.value, top: (MIO_HIT_SIZE - size.value.height) / 2 + 'px',
			right: '0px', width: 2 * MIO_HIT_SIZE + 'px'
		}
		const inset = (hit.value - size.value.roundHeight) / 2 + 'px'
		const { palette } = colors.value
		return {
			top: inset, left: inset, right: inset, height: size.value.roundHeight + 'px',
			backgroundColor: theme.isDark ? palette.floatingBg : palette.secondaryBg
		}
	})

	/** 按键禁用态独立于整组，达到上限后仍可减少。 */
	function button(plus: boolean, limit: boolean, pressed: boolean) {
		const disabled = props.disabled || limit
		const { palette, icon, plus: add, minus: subtract } = colors.value
		if (round.value || separate.value) {
			const circle = plus ? add : subtract
			const diameter = (round.value ? size.value.roundHeight - 2 * MIO_GAP_XS : size.value.height) + 'px'
			const idle = disabled && separate.value ? palette.disabledShallowBg : circle.fill
			return {
				color: disabled ? palette.disabledColor : circle.icon,
				style: { width: diameter, height: diameter, backgroundColor: pressed && !disabled ? circle.pressed : idle },
				highlight: ''
			}
		}
		return {
			color: disabled ? palette.disabledColor : icon,
			style: surface.value,
			highlight: pressed && !disabled && pill.value ? (theme.isDark ? 'mio-pressed-inset-dark' : 'mio-pressed-inset') : ''
		}
	}
	return { split, pill, round, separate, iconSize, textStyle, unitStyle, inputStyle, digitStyle, alignEnd,
		inlineEdit, numberStyle, hintColor, focusStyle, surface, hitStyle, fieldStyle, capsule, button }
}
