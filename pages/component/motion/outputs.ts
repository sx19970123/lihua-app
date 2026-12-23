import { computed, getCurrentInstance, onMounted, ref, shallowRef, watch } from 'vue'
import { splitNumber } from '@/components/mio-count-to/core/format'
import { countToDuration } from '@/components/mio-count-to/core/player'
import { restingColumns, planRoll } from '@/components/mio-count-to/core/roll'
import { useRollLayout } from '@/components/mio-count-to/core/layout'
import { circleCanvasStyle, useCircleCanvas } from '@/components/mio-progress-circle/core/canvas'
import { drawCircle } from '@/components/mio-progress-circle/core/draw'
import { circleColors, circleMetrics } from '@/components/mio-progress-circle/core/presentation'
import { numberStyle } from '@/shared/mio/number-style'
import type { Motion, PlaybackOptions } from '@/shared/mio/motion/index'
import { MIO_LEADING_2XL, MIO_TEXT_2XL } from '@/utils/mio/tokens'
import type { MotionSample } from './scenes'

/** 复用现有格式化和滚字轨迹。每次改目标先保存当前列，再由 Motion 的进度目标驱动。 */
export function numberOutput(api: Motion, initial: number) {
	const style = numberStyle({ fontSize: MIO_TEXT_2XL + 'px', lineHeight: MIO_LEADING_2XL + 'px', fontWeight: '700' })
	const text = ref(String(initial))
	const columns = shallowRef(restingColumns(splitNumber(initial)))
	const layout = useRollLayout(columns, () => style)
	const count = api.effect(initial, n => { text.value = String(Math.round(n)) })
	let previous = initial

	function play(sample: Extract<MotionSample, { id: 'value' }>, fill: UniElement,
		speed: number, options: PlaybackOptions) {
		const { target, mode } = sample
		const timing = { duration: countToDuration(mode) / speed, ease: mode === 'roll' ? 'linear' : 'outCubic' } as const
		const line = api.timeline(options)
		if (mode === 'roll') {
			const roll = planRoll(columns.value, restingColumns(splitNumber(target)), target - previous)
			const progress = api.effect(0, t => { columns.value = roll.sample(t) })
			line.to(progress, { value: 1, ...timing }, 0)
		} else line.to(count, { value: target, ...timing }, 0)
		previous = target
		return line.to(fill, { scaleX: target / 100, ...timing }, 0).play()
	}
	return { text, layout, play }
}

/** 画布晚于动画就绪时只补画最新值，离开页面由 useCircleCanvas 清理异步准备。 */
export function circleOutput(api: Motion, first: MotionSample, dark: () => boolean) {
	const instance = getCurrentInstance()!
	const canvasId = 'motion-circle-' + instance.uid
	const ctx = shallowRef<CanvasRenderingContext2D | null>(null)
	const ready = ref(false)
	const side = ref(0)
	const spec = first.id === 'draw' ? first : null
	const metrics = circleMetrics(spec ?? {}, null)
	const canvasStyle = circleCanvasStyle(metrics.side)
	const colors = computed(() => circleColors(spec ?? {}, dark(), false))

	function paint(value: number) {
		if (!ctx.value || !spec) return
		drawCircle(ctx.value, {
			...metrics, ...colors.value, value, variant: spec.variant, phase: 'running',
			appear: 1, exit: 0, angle: 0, length: 0, strength: 0
		})
	}
	const progress = api.effect(spec?.target ?? 0, paint)
	if (spec) {
		useCircleCanvas(instance.proxy!, canvasId, side, ctx, ready)
		onMounted(() => { side.value = metrics.side })
		watch([ctx, colors], () => paint(progress.value), { flush: 'post' })
	}
	return { canvasId, canvasStyle, progress, ready }
}
