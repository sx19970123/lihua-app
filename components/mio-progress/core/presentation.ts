import { computed, type Ref } from 'vue'
import { darkPalette, lightPalette, mix, readableColorOn, resolveColors, solidLabelColors } from '@/utils/mio/components/color'
import { MIO_GAP_XS, MIO_HIT_SIZE, MIO_LEADING_SM } from '@/utils/mio/tokens'
import { TRACK_METRICS } from '@/shared/mio/track/geometry'
import { GRADIENT_BLEED, gradientTails, scaledGradient, trackCorners } from '@/shared/mio/track/gradient'
import { progressPose } from './readout'
import type { useProgressConfig } from './config'
import type { MioProgressProps } from '../types'

type Config = ReturnType<typeof useProgressConfig>
type Input<T> = Readonly<Ref<T>>

/** 底轨默认混入进度色。渐变只绘在填充层，雾色和底轨跟随首个端点。 */
export function progressColors(color: string, trackColor: string, dark: boolean, failed: boolean, empty: boolean) {
	const palette = dark ? darkPalette : lightPalette
	let input = failed ? 'danger' : color
	let tint = resolveColors(input, dark)
	if (!tint) {
		input = 'primary'
		tint = resolveColors(input, dark)!
	}
	const fill = solidLabelColors(input, tint, dark)
	const fog = tint.base ?? tint.backgroundImage?.match(/#[\da-f]{6}/i)?.[0] ?? palette.primary
	const rail = failed && empty ? null : resolveColors(trackColor, dark)
	const background = mix(palette.emphasisBg, fog, dark ? 21 : 11)
	const track = rail?.base ? solidLabelColors(trackColor, rail, dark)
		: { background, text: readableColorOn(fog, background, 7) }
	return {
		track: track.background, trackInk: track.text, fill: fill.background, fillInk: fill.text,
		graphicTrack: rail?.base ?? background, graphicFill: tint.base ?? fill.background, fog,
		outsideInk: readableColorOn(fog, palette.pageBg, 7),
		gradient: tint.backgroundImage ? { backgroundImage: tint.backgroundImage } : null
	}
}

/** 静止时使用图形色，文字进入轨道时切到有足够对比度的色对。 */
export function useProgressColors(config: Config, theme: { isDark: boolean }, failed: Input<boolean>,
	percent: Input<number>, reveal: Input<number>) {
	const palette = computed(() => progressColors(config.color.value, config.trackColor.value, theme.isDark,
		failed.value, failed.value && percent.value === 0))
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

/** 以轨道中心为共同原点，预留展开上缘和细条文字下缘，按压不改变占位。 */
export function useProgressLayout(props: MioProgressProps, config: Config, press: Input<number>, reading: Input<boolean>) {
	const metrics = computed(() => TRACK_METRICS[config.size.value === 'medium' ? 'default' : config.size.value])
	const resting = computed(() => props.trackSize != null && Number.isFinite(props.trackSize) && props.trackSize > 0
		? Math.min(props.trackSize, MIO_HIT_SIZE) : metrics.value.track)
	const expanded = computed(() => Math.max(resting.value, metrics.value.expanded))
	const pose = computed(() => progressPose(config.thick.value ? 1 : press.value, config.full.value))
	const breadth = computed(() => resting.value + (expanded.value - resting.value) * pose.value.open)
	const bounds = computed(() => {
		const active = config.pressable.value
		const above = (config.thick.value || active ? expanded.value : resting.value) / 2
		const belowText = !config.thick.value && reading.value
		const drop = belowText ? Math.max(18, resting.value / 2 + MIO_GAP_XS + MIO_LEADING_SM / 2) : 0
		const below = belowText ? drop + MIO_LEADING_SM / 2 : above
		const height = Math.max(active ? MIO_HIT_SIZE : 0, above + below)
		return { height, center: (height + above - below) / 2, drop }
	})
	const railStyle = computed(() => ({ height: bounds.value.height + 'px' }))
	const trackStyle = computed(() => ({
		top: bounds.value.center - breadth.value / 2 + 'px', height: breadth.value + 'px'
	}))
	const labelOffset = computed(() => breadth.value / 2 + bounds.value.drop * (1 - pose.value.rise))
	return { pose, breadth, railStyle, trackStyle, labelOffset }
}

/** 两层文字使用同一宽度和原点。上层只裁切填充段，下层允许文字跳出轨道。 */
export function useProgressLayers(colors: ReturnType<typeof useProgressColors>, length: Input<number>,
	breadth: Input<number>, fill: Input<number>) {
	const span = computed(() => fill.value / 100)
	const bleed = computed(() => {
		// #ifdef APP-IOS
		if (colors.value.gradient && length.value > 0 && span.value > 0) return GRADIENT_BLEED
		// #endif
		return 0
	})
	const gradientStyle = computed(() => {
		const gradient = colors.value.gradient
		// #ifdef APP-IOS
		if (gradient && bleed.value) return scaledGradient(gradient.backgroundImage, Math.ceil(length.value) + MIO_HIT_SIZE,
			span.value * length.value, breadth.value, false)
		// #endif
		return gradient
	})
	const trackTails = computed(() => bleed.value
		? gradientTails(0, span.value, length.value, breadth.value, false, colors.value.track) : [])
	const background = computed(() => ({ backgroundColor: bleed.value ? 'transparent' : colors.value.track }))
	const layers = computed(() => {
		const base = { key: 'track', filled: false, style: { width: '100%' } }
		if (span.value <= 0) return [base]
		const cross = -bleed.value + 'px'
		const style = {
			width: fill.value + '%', backgroundColor: colors.value.fill, top: cross, bottom: cross,
			...trackCorners(true, span.value === 1, breadth.value, false)
		}
		return [base, { key: 'fill', filled: true, style }]
	})
	return { bleed, trackTails, background, gradientStyle, layers }
}
