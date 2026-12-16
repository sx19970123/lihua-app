import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import { alpha, darkPalette, lightPalette, pickTextOn, resolveColors } from '@/utils/mio/components/color'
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

/** 底轨和填充分别选取文字颜色，收尾时使用更亮的扫光。 */
export function progressColors(props: MioProgressProps, dark: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const tint = resolveColors(props.phase === 'failed' ? 'danger' : props.color ?? 'primary', dark)
	const track = resolveColors(props.trackColor ?? '', dark)?.base ?? palette.secondaryActiveBg
	const fill = tint?.base ?? palette.primary
	const trackInk = pickTextOn(track) ?? palette.emphasisColor
	const fillInk = tint?.backgroundImage ? tint.text : pickTextOn(fill) ?? palette.emphasisColor
	const shine = props.phase === 'finishing'
	const light = alpha(MIO_ON_COLOR, shine ? .64 : .43)
	const clear = alpha(MIO_ON_COLOR, 0)
	return {
		track, trackInk, fillInk,
		fill: tint?.backgroundImage ? 'transparent' : fill,
		gradient: tint?.backgroundImage ? { backgroundImage: tint.backgroundImage } : null,
		sheen: 'linear-gradient(to right,' + clear + ',' + light + (shine ? ' 54%,' : ' 83%,') + clear + ')'
	}
}
