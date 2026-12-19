import {
	darkPalette,
	lightPalette,
	readableColorOn,
	resolveColors,
	resolveSeed,
	solidLabelColors
} from '@/utils/mio/components/color'

/** 头像表面与描边解析结果。 */
export interface AvatarResolvedColors {
	/** 纯色背景，空串表示沿用默认 CSS 变量。 */
	background: string
	/** 渐变背景，空串表示无渐变。 */
	backgroundImage: string
	/** 文本与图标前景色，空串表示沿用默认 CSS 变量。 */
	foreground: string
}

/** 经 color.ts 自动换算背景色与前景色，未传时保持空串以复用默认令牌。 */
export function resolveAvatarSurfaceColors(
	backgroundInput: string | undefined,
	colorInput: string | undefined,
	isDark: boolean
): AvatarResolvedColors {
	const themePalette = isDark ? darkPalette : lightPalette
	const bgTrimmed = backgroundInput?.trim() ?? ''
	const fgTrimmed = colorInput?.trim() ?? ''

	let background = ''
	let backgroundImage = ''
	let actualBg = themePalette.secondaryBg
	let autoFg = ''

	if (bgTrimmed !== '') {
		const bgPalette = resolveColors(bgTrimmed, isDark)
		if (bgPalette != null) {
			if (bgPalette.backgroundImage != null) {
				backgroundImage = bgPalette.backgroundImage
				autoFg = bgPalette.text
				actualBg = ''
			} else {
				const solid = solidLabelColors(bgTrimmed, bgPalette, isDark)
				background = solid.background
				actualBg = solid.background
				// 复用 color.ts 实底优选白色阈值，仅在极浅底色上回落黑色。
				autoFg = bgPalette.solidText ?? solid.text
			}
		} else {
			background = bgTrimmed
			actualBg = ''
		}
	}

	let foreground = autoFg
	if (fgTrimmed !== '') {
		const fgPalette = resolveColors(fgTrimmed, isDark)
		if (fgPalette != null) {
			const fgSeed = resolveSeed(fgTrimmed, isDark)
			const base = (fgSeed === '#ffffff' || fgSeed === '#000000')
				? fgSeed
				: (fgPalette.base ?? fgPalette.text)
			foreground = actualBg !== '' ? readableColorOn(base, actualBg) : base
		} else {
			foreground = fgTrimmed
		}
	}

	return { background, backgroundImage, foreground }
}

/** 经 color.ts 换算纯色描边，忽略渐变，非 color.ts 格式原样透传。 */
export function resolveAvatarBorderColor(borderColorInput: string | undefined, isDark: boolean): string {
	const trimmed = borderColorInput?.trim() ?? ''
	if (trimmed === '') return ''
	const palette = resolveColors(trimmed, isDark)
	if (palette != null) {
		if (palette.backgroundImage != null) return ''
		return palette.base ?? ''
	}
	return trimmed
}
