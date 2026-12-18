import type { Clock } from './clock'
import { linear } from './easing'
import type { Instruction } from './expression'
import type { Property } from './properties'
import type { Track } from './timeline'
import type { MotionPresentation } from './types'

/** 声明时只下发一次。节点按 layers 的次序单独解析，不序列化宿主或业务回调。 */
export interface ScenePlan {
	version: 1
	inputs: number[]
	code: Instruction[]
	layers: { base: number[], bindings: { key: Property, id: number }[], morph?: string }[]
	events: number[]
}

export interface SceneTrack {
	value: number
	position: number
	duration: number
	direction: number
	spans: { start: number, end: number, from: number, to: number, curve: number[] }[]
}

export interface SceneFrame {
	revision: number
	positions: number[]
	events: boolean[]
	presentation?: (MotionPresentation | null)[]
	error?: string
	fallback?: string
}

export interface SceneSession {
	readonly path?: 'web' | 'ios'
	update(revision: number, tracks: SceneTrack[]): boolean
	read(presentation?: boolean): SceneFrame | null
	dispose(): void
}

export type AttachScene = (targets: UniElement[], plan: ScenePlan,
	notify: (frame: SceneFrame) => void, clock: Clock) => SceneSession | string

export function stationary(value: number): SceneTrack {
	return { value, position: 0, duration: 0, direction: 0, spans: [] }
}

export function describeTrack(track: Track, value: number, position: number, duration: number, direction: number): SceneTrack {
	const spans = track.spans.map(({ start, end, from, to, curve }) => {
		const parameters = curve === linear ? [0] : curve.bezier ? [1, ...curve.bezier] : curve.parameters
		if (!parameters) throw new Error('此曲线需要脚本计算')
		return { start, end, from, to, curve: parameters }
	})
	return { value, position, duration, direction, spans }
}
