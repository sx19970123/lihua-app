import type { Clock } from '../core/clock'
import { linear } from '../core/easing'
import type { Instruction } from './expression'
import type { Property } from '../core/properties'
import type { Track } from '../core/timeline'
import type { MotionFrameStats, MotionPresentation, MotionValue, NativePath } from '../types'
import type { FollowDriver } from '../gesture/follow'

const followIds = new WeakMap<MotionValue, string>()

/** 控件内部把一个只读坐标交给联动。原生路径只登记来源，普通移动不跨桥。 */
export function linkFollow(driver: Pick<FollowDriver, 'id' | 'observe'>, input: MotionValue) {
	if (driver.id) {
		followIds.set(input, driver.id)
		return () => { followIds.delete(input) }
	}
	if (!driver.observe) throw new Error('跟手位置不可用')
	return driver.observe(px => input.set(px))
}

export function followInput(inputs: MotionValue[]) {
	const index = inputs.findIndex(input => followIds.has(input))
	if (index < 0) return undefined
	if (inputs.some((input, i) => i !== index && followIds.has(input))) throw new Error('联动只允许一个跟手来源')
	return { index, id: followIds.get(inputs[index])! }
}

export interface SceneBinding {
	key: Property
	/** 数值属性读取结果本身，颜色属性读取混合进度。 */
	id: number
	/** 两端按无符号 RRGGBBAA 编码，仅颜色属性携带。 */
	colors?: [number, number]
}

/** 声明时只下发一次。节点按 layers 的次序单独解析，不序列化宿主或业务回调。 */
export interface ScenePlan {
	version: 1 | 2
	follow?: { index: number, id: string }
	preferHighFrameRate?: boolean
	measureFrameIntervals?: boolean
	inputs: number[]
	code: Instruction[]
	layers: { base: number[], bindings: SceneBinding[], morph?: string }[]
	events: number[]
}

export interface SceneTrack {
	value: number
	position: number
	duration: number
	direction: number
	spans: { start: number, end: number, from: number, to: number, curve: number[] }[]
}

/** 条件保留布尔值，跨档事件只传给定表达式的整数。 */
export type SceneEvent = boolean | number

export interface SceneFrame {
	revision: number
	positions: number[]
	followPosition?: number
	events: SceneEvent[]
	frameStats?: MotionFrameStats
	presentation?: (MotionPresentation | null)[]
	error?: string
	fallback?: string
}

export interface SceneSession {
	readonly path?: 'web' | NativePath
	update(revision: number, tracks: SceneTrack[]): boolean
	read(presentation?: boolean): SceneFrame | null
	dispose(): void
}

export type AttachScene = (targets: UniElement[], plan: ScenePlan,
	notify: (frame: SceneFrame) => void, clock: Clock) => SceneSession | string

export function stationary(value: number): SceneTrack {
	return { value, position: 0, duration: 0, direction: 0, spans: [] }
}

/** 轨道各段的形状固定，编码结果可以随新的播放位置反复下发。 */
export function describeSpans(track: Track): SceneTrack['spans'] {
	return track.spans.map(({ start, end, from, to, curve }) => {
		const parameters = curve === linear ? [0] : curve.bezier ? [1, ...curve.bezier] : curve.parameters
		if (!parameters) throw new Error('此曲线需要脚本计算')
		return { start, end, from, to, curve: parameters }
	})
}

export function describeTrack(track: Track, value: number, position: number, duration: number, direction: number): SceneTrack {
	return { value, position, duration, direction, spans: describeSpans(track) }
}
