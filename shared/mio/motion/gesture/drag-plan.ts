import { clamp, currentValues, write, type Property, type Values } from '../core/properties'
import type { DragOptions, ExecutionPath } from '../types'
import { frameRateHint } from '../core/frame-rate'

interface Mapping {
	key: Property
	from: number
	to: number
}

export interface DragPlan {
	preferHighFrameRate?: boolean
	axis: 'x' | 'y'
	min: number
	max: number
	step: number
	initial: number
	inertia: boolean
	overshoot: number
	changes: boolean
	layers: { target: UniElement, mappings: Mapping[], frame: Values }[]
}

export type Phase = 'start' | 'change' | 'release' | 'complete' | 'cancel'
export type Input = (phase: Phase, value: number, velocity: number) => void
export interface Gesture {
	readonly path?: ExecutionPath
	readonly reason?: string | null
	set(value: number): void
	/** 原生跟手时回传当前连续位置，让下一段运动从可见位置接管。 */
	dispose(): number | null | void
}
export type Bind = (area: UniElement, plan: DragPlan, input: Input) => Gesture | string

export function bounded(plan: DragPlan, value: number) {
	return Math.max(plan.min, Math.min(plan.max, value))
}

export function snapped(plan: DragPlan, value: number) {
	const { min, max, step } = plan
	const v = bounded(plan, value)
	if (!step) return v
	const nearest = min + Math.round((v - min) / step) * step
	return max - v < Math.abs(nearest - v) ? max : Math.min(max, nearest)
}

export function prepare(options: DragOptions): DragPlan {
	const { range: [min, max], axis, initial = min, step = 0, overshoot = 0, inertia = false } = options
	if ((axis !== 'x' && axis !== 'y') || ![min, max, initial, step, overshoot].every(Number.isFinite) ||
		max <= min || step < 0 || overshoot < 0 || !options.bindings.length) {
		throw new RangeError('拖动需要有效的轴、递增的行程、非负步长和至少一个联动目标')
	}
	const items = new Map<UniElement, Mapping[]>()
	for (const { target, property, output } of options.bindings) {
		if (!target?.style?.setProperty || !['x', 'y', 'opacity', 'scale', 'rotate'].includes(property) ||
			output.length !== 2 || !output.every(Number.isFinite)) {
			throw new TypeError('请检查联动目标、属性和输出范围')
		}
		const mappings = items.get(target) ?? []
		const keys: Property[] = property === 'scale' ? ['scaleX', 'scaleY'] : [property]
		for (const key of keys) {
			if (mappings.some(m => m.key === key)) throw new RangeError('重复的联动属性 ' + key)
			mappings.push({ key, from: output[0], to: output[1] })
		}
		items.set(target, mappings)
	}
	const layers = Array.from(items, ([target, mappings]) => ({ target, mappings, frame: {} }))
	const plan: DragPlan = { axis, min, max, step, initial, overshoot, inertia, changes: !!options.onChange, layers }
	if (options.frameRate !== undefined) plan.preferHighFrameRate = frameRateHint(options.frameRate)
	plan.initial = snapped(plan, initial)
	return plan
}

export function drawDrag(plan: DragPlan, value: number, rememberOnly = false) {
	const ratio = (value - plan.min) / (plan.max - plan.min)
	for (const { target, mappings, frame } of plan.layers) {
		for (const { key, from, to } of mappings) frame[key] = clamp(key, from + ratio * (to - from))
		if (rememberOnly) Object.assign(currentValues(target), frame)
		else write(target, frame, false, mappings)
	}
}
