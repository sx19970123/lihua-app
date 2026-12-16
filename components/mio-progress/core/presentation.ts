import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import { alpha, darkPalette, lightPalette, mix, pickTextOn, resolveColors, solidLabelColors } from '@/utils/mio/components/color'
import { MIO_ON_COLOR } from '@/utils/mio/tokens'
import type { MioProgressPhase, MioProgressProps } from '../types'

const phaseText = { preparing: '准备中', finishing: '收尾中', completed: '已完成', failed: '失败' }

/** 仅显式进入收尾或完成才强制满格。失败按调用方保留的数值展示。 */
function progressValue(value: number | undefined, phase: MioProgressPhase) {
	if (phase === 'preparing') return 0
	if (phase === 'finishing' || phase === 'completed') return 100
	return value != null && Number.isFinite(value) ? Math.max(0, Math.min(value, 100)) : 0
}

/** 连续更新从当前画面接续，读数始终表示真实进度。 */
export function useProgressValue(props: MioProgressProps, visible: Ref<boolean>) {
	const phase = computed(() => props.phase ?? 'running')
	const value = computed(() => progressValue(props.value, phase.value))
	const text = computed(() => {
		if (props.showValue === false) return ''
		if (props.valueFormatter) return props.valueFormatter(value.value, phase.value)
		if (phase.value !== 'running') return phaseText[phase.value]
		// 小数按真实比例填充，接近两端时避免提前显示为零或满格。
		if (value.value > 0 && value.value < 1) return '<1%'
		if (value.value > 99 && value.value < 100) return '>99%'
		return Math.round(value.value) + '%'
	})
	const fill = ref(value.value)
	const player = createSliderPlayback()
	watch([value, phase, visible], ([target, state, shown], [, previous]) => {
		player.cancel()
		const from = fill.value
		if (!shown || state !== 'running' || previous !== 'running' || target === from) {
			fill.value = target
			return
		}
		const duration = 90 + 130 * Math.sqrt(Math.abs(target - from) / 100)
		player.play(ms => {
			const t = Math.min(1, ms / duration)
			fill.value = t === 1 ? target : target + (from - target) * (1 - t) ** 2
			return t === 1
		})
	})
	onBeforeUnmount(player.cancel)
	const effect = computed(() => {
		if (!visible.value) return ''
		if (phase.value === 'preparing') return 'prepare'
		if (phase.value === 'finishing') return 'finish'
		return phase.value === 'running' && props.pulse && value.value > 0 ? 'pulse' : ''
	})
	return { value, fill, text, effect }
}

/** 有读数的实底沿用按钮的色对，底轨与填充分开选字。 */
function progressColors(props: MioProgressProps, dark: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const input = props.phase === 'failed' ? 'danger' : props.color ?? 'primary'
	const tint = resolveColors(input, dark)
	const fill = tint ? solidLabelColors(input, tint, dark) : { background: palette.primarySolid, text: MIO_ON_COLOR }
	const trackColor = props.trackColor ?? ''
	const rail = resolveColors(trackColor, dark)
	const track = rail?.base ? solidLabelColors(trackColor, rail, dark)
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
