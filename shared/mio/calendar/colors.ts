import { darkPalette, lightPalette, readableColorOn, resolveColors } from '@/utils/mio/components/color'

/** 日历和时间选择共用单色。渐变没有单色底与范围色，和无效输入一样回退主题主色。 */
export function calendarColors(dark: boolean, color?: string) {
	const palette = dark ? darkPalette : lightPalette
	const custom = typeof color === 'string' ? resolveColors(color, dark) : null
	const primary = custom?.base ? custom : resolveColors('primary', dark)!
	const base = primary.base!
	return {
		accent: base,
		solid: primary.solidText!,
		tint: primary.tintBgHover!,
		normal: palette.emphasisColor,
		disabled: palette.disabledColor,
		secondaryBg: palette.secondaryBg,
		surfaceAccent: readableColorOn(base, palette.emphasisBg, 3),
		timeText: readableColorOn(base, palette.secondaryBg)
	}
}

export type CalendarColors = ReturnType<typeof calendarColors>
