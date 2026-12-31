import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createNumberFollower } from '@/shared/mio/motion/core/number-follower'
import type { MioProgressContext, MioProgressPhase, MioProgressValueProps } from './types'

const phaseText = { preparing: '准备中', finishing: '收尾中', completed: '已完成', failed: '失败' }
const MAX_FILL_MS = 220

type ProgressInput = MioProgressValueProps & { percent?: number }

/** 仅显式进入收尾或完成才强制满格。失败按调用方保留的数值展示。 */
export function progressValue(value: number | undefined, phase: MioProgressPhase, min = 0, max = 100) {
	if (phase === 'preparing') return min
	if (phase === 'finishing' || phase === 'completed') return max
	return value != null && Number.isFinite(value) ? Math.max(min, Math.min(value, max)) : min
}

/** 反算百分比对应的实际值。精确保留端点，跨度溢出时用端点加权。 */
function valueAtPercent(percent: number, min: number, max: number) {
	if (min === 0 && max === 100) return percent
	if (percent === 0) return min
	if (percent === 100) return max
	const span = max - min
	const product = span * percent
	if (Number.isFinite(product)) return min + product / 100
	const ratio = percent / 100
	return Number.isFinite(span) ? min + span * ratio : min * (1 - ratio) + max * ratio
}

/** 越界值截到端点。准备、收尾和完成时数值与轨道保持一致。 */
export function progressContext(input: ProgressInput): MioProgressContext {
	const phase = input.phase ?? 'running'
	let min = input.min ?? 0
	let max = input.max ?? 100
	if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
		min = 0
		max = 100
	}
	const current = input.value
	if (current == null && input.percent != null) {
		const percent = progressValue(input.percent, phase)
		return { min, max, value: valueAtPercent(percent, min, max), percent, phase }
	}
	const value = progressValue(current, phase, min, max)
	// 两个有限端点相减也可能溢出。先等比缩小跨度，再求比例。
	const span = max - min
	const ratio = Number.isFinite(span) ? (value - min) / span : (value / 2 - min / 2) / (max / 2 - min / 2)
	const percent = min === 0 && max === 100 ? value : ratio * 100
	return { min, max, value, percent, phase }
}

/** 未到端点时避免四舍五入出 0% 或 100%。 */
function percentage(value: number) {
	if (value > 0 && value < 1) return '<1%'
	if (value > 99 && value < 100) return '>99%'
	return Math.round(value) + '%'
}

/** 仅可见且持续进行时平滑追随，切阶段或离屏时直接对齐真实值。 */
export function useProgressFill(value: Readonly<Ref<number>>, phase: Readonly<Ref<MioProgressPhase>>, visible: Readonly<Ref<boolean>>) {
	const fill = ref(value.value)
	const track = createNumberFollower(fill.value, next => { fill.value = next },
		{ span: 100, minDuration: 90, maxDuration: MAX_FILL_MS })
	watch([value, phase, visible], ([target, state, shown], [, previous, wasShown]) => {
		if (shown && wasShown && state === 'running' && previous === 'running') track.to(target)
		else track.set(target)
	})
	onBeforeUnmount(track.cancel)
	return fill
}

/** 读数和持续动效由真实进度决定，不受填充动画或组件是否离屏影响。 */
export function useProgressValue(props: ProgressInput, visible: Readonly<Ref<boolean>>, observeUntilComplete?: () => boolean) {
	const context = computed(() => progressContext(props))
	const phase = computed(() => props.phase ?? 'running')
	const value = computed(() => context.value.percent)
	const text = computed(() => {
		if (props.showValue === false) return ''
		const format = props.valueFormatter
		if (format) return format(context.value)
		if (phase.value === 'paused') return '已暂停 ' + percentage(value.value)
		if (phase.value !== 'running') return phaseText[phase.value]
		return percentage(value.value)
	})
	const effect = computed(() => {
		if (!visible.value) return ''
		if (phase.value === 'preparing') return 'prepare'
		if (phase.value === 'finishing') return 'finish'
		return phase.value === 'running' && props.pulse && value.value > 0 ? 'pulse' : ''
	})
	// 没有循环动效时，连续收到两次改值才开始观察。离屏后仍按上报节奏决定何时停止观察。
	const streaming = ref(false)
	let lastChange = -Infinity
	watch(() => visible.value && phase.value === 'running' && !props.pulse ? value.value : null, (next, prev) => {
		const now = Date.now()
		const changed = next != null && prev != null
		streaming.value = changed && now - lastChange <= MAX_FILL_MS
		lastChange = changed ? now : -Infinity
	})
	// 等插槽更新后再判断。持续观察期间只记上报时间，切回按需观察时只等待剩余时间。
	watch(() => streaming.value && !observeUntilComplete?.(), (active, _, cleanup) => {
		if (!active) return
		/** 按最后一次上报时间结束跟踪。 */
		function checkIdle() {
			const remaining = MAX_FILL_MS - (Date.now() - lastChange)
			if (remaining > 0) timer = setTimeout(checkIdle, remaining)
			else streaming.value = false
		}
		let timer: ReturnType<typeof setTimeout> | undefined
		checkIdle()
		cleanup(() => { if (timer != null) clearTimeout(timer) })
	}, { flush: 'post' })
	const tracking = computed(() => !!effect.value || streaming.value)
	return { context, value, phase, text, effect, tracking }
}
