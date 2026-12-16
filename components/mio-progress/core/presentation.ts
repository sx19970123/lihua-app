import { computed, type Ref } from 'vue'
import { progressValue } from '@/shared/mio/progress/value'
import { alpha, darkPalette, lightPalette, mix, pickTextOn, readableColorOn, resolveColors, solidLabelColors } from '@/utils/mio/components/color'
import { MIO_ON_COLOR } from '@/utils/mio/tokens'
import type { MioProgressProps } from '../types'

/** 有读数的实底沿用按钮的色对，底轨与填充分开选字。 */
function progressColors(props: MioProgressProps, dark: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const input = props.phase === 'failed' ? 'danger' : props.color ?? 'primary'
	const tint = resolveColors(input, dark)
	const fill = tint ? solidLabelColors(input, tint, dark) : { background: palette.primarySolid, text: MIO_ON_COLOR }
	const trackColor = props.trackColor ?? ''
	// 尚无填充时用浅危险色标记底轨，避免为提示失败而虚构一段进度。
	const emptyFailure = props.phase === 'failed' && progressValue(props.value, props.phase) === 0
	const rail = emptyFailure ? null : resolveColors(trackColor, dark)
	const track = emptyFailure && tint?.tintBorder
		? { background: tint.tintBorder, text: readableColorOn(palette.danger, tint.tintBorder) }
		: rail?.base ? solidLabelColors(trackColor, rail, dark)
		: { background: palette.secondaryActiveBg, text: pickTextOn(palette.secondaryActiveBg) ?? palette.emphasisColor }
	const shine = props.phase === 'finishing'
	const light = alpha(MIO_ON_COLOR, shine ? .64 : .43)
	const clear = alpha(MIO_ON_COLOR, 0)
	return {
		track: track.background, trackInk: track.text, fill: fill.background, fillInk: fill.text,
		graphicTrack: rail?.base ?? track.background, graphicFill: tint ? tint.base ?? fill.background : palette.primary,
		gradient: tint?.backgroundImage ? { backgroundImage: tint.backgroundImage } : null,
		sheen: 'linear-gradient(to right,' + clear + ',' + light + (shine ? ' 54%,' : ' 83%,') + clear + ')'
	}
}

/** 细轨保持图形色，在读数淡入前过渡到白字所需的实底色。 */
export function useProgressColors(props: MioProgressProps, theme: { isDark: boolean }, reveal: Readonly<Ref<number>>) {
	const palette = computed(() => progressColors(props, theme.isDark))
	return computed(() => {
		const colors = palette.value
		const t = reveal.value
		if (t >= 1 || (colors.fill === colors.graphicFill && colors.track === colors.graphicTrack)) return colors
		return {
			...colors,
			fill: mix(colors.graphicFill, colors.fill, t * 100),
			track: mix(colors.graphicTrack, colors.track, t * 100)
		}
	})
}
