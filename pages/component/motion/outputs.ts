import { ref, shallowRef } from 'vue'
import { splitNumber } from '@/components/mio-count-to/core/format'
import { countToDuration } from '@/components/mio-count-to/core/player'
import { restingColumns, planRoll } from '@/components/mio-count-to/core/roll'
import { useRollLayout } from '@/components/mio-count-to/core/layout'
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

/** 调试页的时间线控制暂停、跳转和反向，圆环只展示本帧的值。 */
export function circleOutput(api: Motion, first: MotionSample) {
	const reading = ref(first.id === 'draw' ? first.target : 0)
	const progress = first.id === 'draw' ? api.effect(reading.value, n => { reading.value = n }) : null
	return { reading, progress }
}
