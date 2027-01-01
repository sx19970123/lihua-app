import { computed, onBeforeUnmount, shallowReactive, watch, type ComputedRef } from 'vue'
import { curveFor } from '@/shared/mio/motion/core/easing'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import type { StepEntry, StepMetrics } from './model'

const STEP_MS = 240
const RING_SPAN = 0.25
const lineEase = curveFor('ease-out', STEP_MS)

export interface StepFrame {
	line: number
	fill: number
	ring: number
}

/** 将各段的局部进度限制在 0 到 1。 */
function clamp(value: number) {
	return Math.max(0, Math.min(1, value))
}

/** 每段单独缓出，跨步保持相同节奏。正反共用位置，折返时线头不跳动。 */
function paint(frames: StepFrame[], previous: number, position: number, end: number, linePart: number, ringRate: number) {
	const first = Math.max(0, Math.floor(Math.min(previous, position)))
	const last = Math.min(frames.length - 1, Math.ceil(Math.max(previous, position)))
	const fade = Math.abs(position - previous) / RING_SPAN
	for (let i = first; i <= last; i++) {
		const frame = frames[i]
		const distance = position - i
		frame.line = lineEase.at(clamp(distance / linePart))
		frame.fill = clamp(1 + distance / (1 - linePart))
		// 改选后只允许新目标变亮，途经旧目标时从已有亮度继续淡出。
		frame.ring = i === end ? clamp(1 - Math.abs(distance) * ringRate) : Math.max(0, frame.ring - fade)
	}
}

/** 结构相同时沿用绘制节点，布局变化和后台切换直接落位。 */
export function useStepsMotion(entries: ComputedRef<StepEntry[]>, current: ComputedRef<number>,
	metrics: ComputedRef<StepMetrics>, vertical: ComputedRef<boolean>, instant: ComputedRef<boolean>,
	scrollable: ComputedRef<boolean>) {
	const keys = computed<string[]>(previous => {
		const list = entries.value
		if (previous?.length === list.length && list.every((entry, i) => previous[i] === entry.key)) return previous
		return list.map(entry => entry.key)
	})
	const frames = computed(() => keys.value.map(() => shallowReactive<StepFrame>({
		line: 0, fill: 0, ring: 0
	})))
	const layout = computed(() => ({
		frames: frames.value, metrics: metrics.value, vertical: vertical.value, scrollable: scrollable.value
	}))
	const track = createNumberTrack()
	let position = -1

	watch([current, layout, instant], ([to, geometry, snap], [from, previous]) => {
		// 已经停稳时切换动效偏好或显示状态，不必重写整组。
		if (geometry === previous && to === from && position === to) return
		const list = geometry.frames
		if (snap || to < 0 || position < 0 || geometry !== previous) {
			track.cancel()
			position = to
			list.forEach((frame, i) => {
				frame.fill = i <= to ? 1 : 0
				frame.line = i < to ? 1 : 0
				frame.ring = i === to ? 1 : 0
			})
			return
		}
		const distance = Math.abs(to - position)
		// 近距离改选时，用剩余路程补完尚未显示的外环。
		const ringRate = distance > 0 && distance < RING_SPAN ? (1 - list[to].ring) / distance : 1 / RING_SPAN
		const duration = Math.min(420, STEP_MS * (distance < 1 ? distance : Math.sqrt(distance)))
		const linePart = geometry.metrics.variant === 'number' ? 0.6 : 0.75
		track.tween(position, to, duration, next => {
			paint(list, position, next, to, linePart, ringRate)
			position = next
		})
	}, { immediate: true })
	onBeforeUnmount(track.cancel)
	return frames
}
