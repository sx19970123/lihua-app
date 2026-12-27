import {
	darkPalette, gradientPressColor, lightPalette, mix, pickSolidText, readableColorOn, resolveColors, solidLabelColors,
	solidPressColor, tintTextOn
} from '@/utils/mio/components/color'
import type { TagVariant } from '../types'

/** 只在配色、主题或变体变化时求色阶。实底渐变不用于玻璃和淡底。 */
export function tagAppearance(color: string, variant: TagVariant, glass: boolean, checkable: boolean, dark: boolean) {
	const theme = dark ? darkPalette : lightPalette
	const solid = variant === 'solid' && !glass
	const outlined = variant === 'outlined' && !glass
	const base = resolveColors(color, dark)
	const valid = base != null && (!base.backgroundImage || solid)
	const palette = valid ? base : checkable ? resolveColors('primary', dark) : null
	const solidColors = palette && solid
		? solidLabelColors(valid ? color : 'primary', palette, dark) : null
	const neutral = solid ? theme.secondaryColor : theme.secondaryBg
	const ink = solid ? theme.emphasisBg : theme.secondaryColor
	const background = solidColors?.background ?? palette?.tintBg ?? neutral
	const foreground = solidColors?.text ?? (palette ? tintTextOn(palette) : ink)
	// 只为可选纯色计算按下态，深浅主题沿用 Button 的对比度校正。
	const active = solid ? palette?.press : palette?.tintBgHover
	const pressed = !checkable || glass || !active ? background
		: solid ? solidPressColor(background, active, foreground) : readableColorOn(active, foreground)
	const border = palette?.tintBorder ?? theme.borderColor
	const gradient = palette?.backgroundImage ? 'background-image:' + palette.backgroundImage : ''
	const gradientPress = checkable && palette?.backgroundImage ? gradientPressColor(palette.backgroundImage) : ''

	/** 选中、文字、描边共用同一进度。渐变整体切换，避免把渐变字符串当作纯色。 */
	function frame(progress: number, press: number) {
		if (gradient && progress >= .5) {
			return { surface: '', gradient, text: 'color:' + foreground, background: palette?.backgroundImage }
		}
		const p = gradient ? 0 : progress
		const tint = p === 1 ? background : p === 0 ? neutral : mix(neutral, background, p * 100)
		let label = p === 1 ? foreground : p === 0 ? ink : mix(ink, foreground, p * 100)
		let fill = tint
		if (press > 0 && !glass) {
			const down = p === 1 ? pressed : mix(solid ? neutral : theme.secondaryActiveBg, pressed, p * 100)
			fill = mix(tint, down, press * 100)
		}
		if (solid && p > 0 && p < 1 && ink !== foreground) label = pickSolidText(fill) ?? label
		// 实底取消选中时也写入中性底色和前景色，避免移除渐变后露出旧色。
		const styled = solid || (palette != null && p > 0)
		let surface = ''
		if (!glass && (press > 0 || styled)) {
			surface = 'background-color:' + fill
			if (outlined && p > 0) surface += ';border-color:' + (p === 1 ? border : mix(theme.borderColor, border, p * 100))
		}
		return { surface, gradient: '', text: styled ? 'color:' + label : '', background: fill }
	}

	return { base, palette, outlined, frame, gradientPress }
}
