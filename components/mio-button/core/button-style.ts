import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import {
	darkPalette, gradientPressColor, isTransparentTint, lightPalette, readableColorOn, resolveColors,
	resolvePressedTint, solidLabelColors, solidPressColor, tintTextOn
} from '@/utils/mio/components/color'
import { normalizeStyleObject, surfaceBackground } from '@/utils/mio/components/style'
import { resolveGlassForeground, resolveGlassOptions } from '@/utils/mio/components/glass'
import { MIO_GLASS_TINT } from '@/utils/mio/tokens'
import type { ButtonProps, ButtonType, ButtonVariant } from '../types'

type VariantRule = {
	fill: 'solid' | 'tint' | 'none'
	border: 'solid' | 'dashed' | 'none'
	foreground: 'on-solid' | 'on-tint' | 'base' | 'text'
	feedback: 'fill' | 'overlay' | 'content'
	gradient: boolean
	underline: boolean
}
const variantRules: Record<ButtonVariant, VariantRule> = {
	solid: { fill: 'solid', border: 'none', foreground: 'on-solid', feedback: 'fill', gradient: true, underline: false },
	filled: { fill: 'tint', border: 'none', foreground: 'on-tint', feedback: 'fill', gradient: false, underline: false },
	outlined: { fill: 'none', border: 'solid', foreground: 'base', feedback: 'overlay', gradient: false, underline: false },
	dashed: { fill: 'none', border: 'dashed', foreground: 'base', feedback: 'overlay', gradient: false, underline: false },
	text: { fill: 'none', border: 'none', foreground: 'text', feedback: 'content', gradient: false, underline: false },
	link: { fill: 'none', border: 'none', foreground: 'text', feedback: 'content', gradient: false, underline: true }
}
const presets: Record<ButtonType, { variant: ButtonVariant, color: string }> = {
	primary: { variant: 'solid', color: 'primary' },
	default: { variant: 'outlined', color: 'secondary' },
	secondary: { variant: 'outlined', color: 'secondary' },
	dashed: { variant: 'dashed', color: 'secondary' },
	text: { variant: 'text', color: 'primary' },
	link: { variant: 'link', color: 'primary' }
}

// 预设名优先交给项目色板。仅在色板未命中时接受 CSS 单色关键字。
const outlineKeywords = new Set((
	'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue ' +
	'chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen ' +
	'darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue ' +
	'darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick ' +
	'floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink ' +
	'indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
	'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
	'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid ' +
	'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ' +
	'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen ' +
	'paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
	'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
	'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor'
).split(' '))

// 保留描边支持的透明色和函数色，过滤非法的色值与空参数。
function literalOutlineColor(input: string): string {
	const value = input.trim().toLowerCase()
	if (outlineKeywords.has(value) || /^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/.test(value)) return value
	const match = /^(rgba?|hsla?)\(([-+.0-9,% /]+)\)$/.exec(value)
	if (match == null) return ''
	const body = match[2].trim()
	const commaSyntax = body.includes(',')
	const fields = commaSyntax ? body.split(/\s*,\s*/) : body.replace(/\s*\/\s*/, ' ').split(/\s+/)
	if (!commaSyntax && (fields.length === 4) !== body.includes('/')) return ''
	if (fields.length !== 3 && fields.length !== 4) return ''
	const hsl = match[1].startsWith('hsl')
	for (let i = 0; i < fields.length; i++) {
		if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(fields[i])) return ''
		const percent = fields[i].endsWith('%')
		const number = parseFloat(fields[i])
		if (!Number.isFinite(number)) return ''
		if (hsl && i === 0 && !percent) continue
		if (hsl && (i === 0 || (i < 3 && !percent))) return ''
		if (number < 0 || number > (percent ? 100 : i === 3 ? 1 : 255)) return ''
	}
	return value
}

// 统一计算各变体的前景、描边、填充、按压反馈和外壳样式。
export function useButtonStyle(props: Readonly<ButtonProps>, themeStore: { isDark: boolean }, blocked: ComputedRef<boolean>,
	disabled = computed(() => !!props.disabled), inputColor = computed(() => props.color)) {
	const preset = computed(() => presets[props.type ?? 'primary'] ?? presets.primary)
	const appearance = computed(() => props.variant ?? preset.value.variant)
	const rule = computed(() => variantRules[appearance.value] ?? variantRules.solid)
	const outlined = computed(() => rule.value.border !== 'none')
	const color = computed(() => inputColor.value ?? preset.value.color)
	const resolvedGlass = computed(() => resolveGlassOptions(props.glass))
	const plain = computed(() => !resolvedGlass.value.enabled)
	const glassInteractive = computed(() => resolvedGlass.value.interactive && !blocked.value)
	const glassTint = computed(() => resolvedGlass.value.tintColor ?? MIO_GLASS_TINT)
	const pressedGlassTint = computed(() => !plain.value && !glassInteractive.value && !blocked.value
		&& !rule.value.underline ? resolvePressedTint(glassTint.value) : null)
	const glassOverlayPressable = computed(() => !plain.value && !glassInteractive.value
		&& !blocked.value && isTransparentTint(glassTint.value))
	const contentPressable = computed(() => !blocked.value && !glassInteractive.value
		&& !glassOverlayPressable.value
		&& (rule.value.feedback === 'content' || (!plain.value && pressedGlassTint.value == null)))
	const palette = computed(() => {
		if (disabled.value || !plain.value || color.value === 'secondary') return null
		const colors = resolveColors(color.value, themeStore.isDark)
		return colors?.backgroundImage != null && !rule.value.gradient ? null : colors
	})
	const solid = computed(() => rule.value.fill === 'solid' && palette.value != null
		? solidLabelColors(color.value, palette.value, themeStore.isDark) : null)
	const customOutlineColor = computed(() =>
		outlined.value && !disabled.value && plain.value && palette.value == null ? literalOutlineColor(color.value) : '')
	// 渐变独立绘制，离开渐变态时直接移除背景层。
	const gradientStyle = computed(() => {
		const image = palette.value?.backgroundImage
		return image == null ? '' : 'background-image:' + image
	})
	const foreground = computed(() => {
		const theme = themeStore.isDark ? darkPalette : lightPalette
		if (disabled.value) return theme.tertiaryColor
		if (resolvedGlass.value.enabled) {
			return resolveGlassForeground(glassTint.value, themeStore.isDark, props.glass?.backgroundColor)
		}
		if (customOutlineColor.value !== '') return customOutlineColor.value
		const colors = palette.value
		if (colors == null) return theme.emphasisColor
		if (solid.value) return solid.value.text
		if (rule.value.foreground === 'on-tint') return tintTextOn(colors)
		if (color.value.trim().toLowerCase() === 'primary') return theme.primaryText
		const seed = rule.value.foreground === 'base' ? colors.base ?? colors.text : colors.text
		return readableColorOn(seed, themeStore.isDark ? theme.emphasisBg : theme.pageBg)
	})
	const labelStyle = computed(() => 'color:' + foreground.value)
	const linkLineStyle = computed(() => 'background-color:' + foreground.value)
	const fillColor = computed(() => rule.value.fill === 'tint' ? palette.value?.tintBg : solid.value?.background)
	const fillStyle = computed(() => {
		const colors = palette.value
		if (!plain.value || rule.value.fill === 'none') return ''
		const prefix = 'background-color:'
		if (disabled.value) return prefix + 'var(--mio-disabled-shallow-bg)'
		if (colors == null) return prefix + 'var(--mio-secondary-bg)'
		return prefix + (fillColor.value ?? 'transparent')
	})
	const feedbackStyle = computed(() => {
		if (glassOverlayPressable.value) {
			return 'background-color:var(--mio-glass-press)'
		}
		if (blocked.value || !plain.value || rule.value.feedback === 'content') return ''
		const prefix = 'background-color:'
		const colors = palette.value
		if (colors?.backgroundImage) return prefix + gradientPressColor(colors.backgroundImage)
		if (rule.value.feedback === 'overlay') {
			return prefix + 'var(--mio-row-press)'
		}
		const background = rule.value.fill === 'tint' ? colors?.tintBgHover : colors?.press
		if (!background) return prefix + 'var(--mio-secondary-active-bg)'
		return prefix + (solid.value ? solidPressColor(solid.value.background, background, foreground.value)
			: readableColorOn(background, foreground.value))
	})
	const plainRootStyle = computed(() => plain.value ? normalizeStyleObject(props.rootStyle) : undefined)

	// 波纹取实际显示的渐变或填充色。透明按钮允许外壳提供底色。
	function pressBackground() {
		if (rule.value.fill === 'none') return surfaceBackground(plainRootStyle.value)
		return palette.value?.backgroundImage ?? fillColor.value
	}
	const buttonStyle = computed(() => {
		let border = 'transparent'
		if (plain.value && outlined.value) {
			border = disabled.value ? 'var(--mio-disabled-border-color)'
				: palette.value != null || customOutlineColor.value !== '' ? foreground.value : 'var(--mio-border-color)'
		}
		const borderStyle = plain.value && rule.value.border === 'dashed' ? 'dashed' : 'solid'
		return labelStyle.value + ';border-color:' + border + ';border-style:' + borderStyle
	})

	return {
		appearance, rule, color, plain, foreground, labelStyle, linkLineStyle, contentPressable,
		gradientStyle, fillStyle, feedbackStyle, plainRootStyle, buttonStyle, pressBackground,
		resolvedGlass, glassInteractive, glassTint, pressedGlassTint
	}
}
