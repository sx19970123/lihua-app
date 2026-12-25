import { gradientBinding } from '../effects/gradient'
import { frameRateHint } from './frame-rate'
import { morphBinding } from '../effects/morph'
import { curveFor, linear, type Curve } from './easing'
import { channel, interpolate, isEffect, properties, read, type Property, type Values } from './properties'
import type { Keyframe, MotionProps, MotionTarget, Playback, PlaybackOptions, Targets, Timeline, Timing } from '../types'

interface Clip {
	target: MotionTarget
	start: number
	end: number
	from: Values
	to: Values
	curve: Curve
}
export interface Span {
	start: number
	end: number
	from: number
	to: number
	curve: Curve
}
export interface Track {
	key: Property
	implicit: boolean
	spans: Span[]
}
export interface NodePlan {
	target: MotionTarget
	tracks: Track[]
	frame: Values
}
export interface Plan {
	preferHighFrameRate?: boolean
	translateUnit?: '%'
	nodes: NodePlan[]
	duration: number
	repeat: number
	yoyo: boolean
}

export function milliseconds(value: number) {
	if (!Number.isFinite(value) || value < 0) throw new RangeError('时间须为非负毫秒数')
	return value
}

function validateTarget(target: MotionTarget, keys: Property[]) {
	if (!target || (!isEffect(target) && !target.style?.setProperty)) {
		throw new TypeError('动画目标须为已挂载的可写节点或 Motion 效果')
	}
	if (keys.includes('blur') && (!isEffect(target) || target.kind !== 'motion-morph')) {
		throw new TypeError('blur 需要文字绘制层')
	}
	if (keys.some(key => (key === 'value' || key === 'blur') !== isEffect(target))) {
		throw new TypeError('数值效果只接受 value，样式属性需要元素节点')
	}
}

/** 在提交前验证完整计划。无效的第二个节点不能打断正在运行的第一个节点。 */
function compile(clips: Clip[], duration: number, options: PlaybackOptions): Plan {
	const repeat = options.repeat ?? 0
	if (!Number.isSafeInteger(repeat) || repeat < -1 || (repeat === -1 && duration === 0)) {
		throw new RangeError('repeat 须为非负整数，或在非零时长下设为 -1')
	}
	if (!clips.length) throw new Error('时间线没有动画目标')
	const groups = new Map<MotionTarget, Map<Property, Track>>()
	for (const clip of clips.slice().sort((a, b) => a.start - b.start)) {
		let tracks = groups.get(clip.target)
		if (!tracks) {
			if (isEffect(clip.target) && clip.target.kind === 'motion-morph') {
				const binding = morphBinding(clip.target)
				if (!binding || binding.node.isConnected === false) throw new Error('文字绘制层未挂载或已释放')
			}
			const paint = gradientBinding(clip.target)
			if (paint === null || paint?.node.isConnected === false) throw new Error('渐变图层未挂载或已释放')
			tracks = new Map()
			groups.set(clip.target, tracks)
		}
		for (const key of Object.keys(clip.to) as Property[]) {
			const to = clip.to[key]!
			let track = tracks.get(key)
			if (!track) {
				track = { key, implicit: clip.from[key] == null && clip.end > 0, spans: [] }
				tracks.set(key, track)
			}
			const prev = track.spans[track.spans.length - 1]
			if (prev && clip.start < prev.end) throw new RangeError('同一时间线内 ' + key + ' 的时间段重叠')
			const start = clip.from[key] ?? prev?.to ?? (clip.end === 0 ? to : read(clip.target, key))
			// set 放在首帧、再接 to，是常用的初始姿态写法。把初值并入轨道，避免多一次离散切换。
			if (prev?.end === 0 && (clip.start === 0 || start === prev.to)) track.spans.pop()
			track.spans.push({ start: clip.start, end: clip.end, from: start, to, curve: clip.curve })
		}
	}
	const nodes = Array.from(groups, ([target, tracks]) => ({ target, tracks: Array.from(tracks.values()), frame: {} }))
	const plan: Plan = { nodes, duration, repeat, yoyo: !!options.yoyo }
	if (options.frameRate !== undefined) plan.preferHighFrameRate = frameRateHint(options.frameRate)
	return plan
}

/** 替换在途任务时，先释放旧写入权，再取它停下来的值作为隐式起点。 */
export function rebase(plan: Plan) {
	for (const node of plan.nodes) {
		for (const track of node.tracks) {
			if (track.implicit) track.spans[0].from = read(node.target, track.key)
		}
	}
}

/** 同一轨道可能有数百个采样段。反播和跳转也按时间定位，不从头遍历。 */
export function spanAt(track: Track, time: number) {
	const { spans } = track
	let lo = 0, hi = spans.length
	while (lo + 1 < hi) {
		const mid = (lo + hi) >>> 1
		if (spans[mid].start <= time) lo = mid
		else hi = mid
	}
	return spans[lo]
}

export function sample(track: Track, time: number): number {
	const span = spanAt(track, time)
	if (time < span.start) return span.from
	if (time >= span.end) return span.to
	const t = (time - span.start) / (span.end - span.start)
	return interpolate(track.key, span.from, span.to, span.curve.at(t))
}

/** 速度来自同一轨迹，与上一帧间隔无关。线性段取精确斜率，其他曲线在采样点附近估算。 */
export function velocity(track: Track, t: number) {
	const { start, end, curve, from, to } = spanAt(track, t)
	if (t < start || t >= end || from === to) return 0
	if (t === start && curve.initialVelocity != null) return (to - from) * curve.initialVelocity
	if (curve === linear) return (to - from) / (end - start) * 1000
	const h = Math.min(.1, (end - start) / 1000)
	const a = Math.max(start, t - h), b = Math.min(end, t + h)
	return (sample(track, b) - sample(track, a)) / (b - a) * 1000
}

export function channels(node: NodePlan) {
	return new Set(node.tracks.map(track => channel(track.key)))
}

export function timeline(options: PlaybackOptions, submit: (plan: Plan) => Playback): Timeline {
	const clips: Clip[] = []
	let cursor = 0

	function add(targets: Targets, frames: readonly Keyframe[], timing: Timing, at = cursor) {
		const list: readonly MotionTarget[] = Array.isArray(targets) ? targets : [targets as MotionTarget]
		if (!list.length || frames.length < 2) throw new RangeError('请提供目标及至少两个关键帧')
		const start = milliseconds(at) + milliseconds(timing.delay ?? 0)
		const duration = milliseconds(timing.duration ?? 300)
		const stagger = milliseconds(timing.stagger ?? 0)
		let last = 0
		const next: Clip[] = []
		let from = properties(frames[0])
		if ((frames[0].offset ?? 0) !== 0) throw new RangeError('第一个关键帧的 offset 必须为 0')
		for (let i = 1; i < frames.length; i++) {
			const frame = frames[i]
			const offset = frame.offset ?? i / (frames.length - 1)
			if (!Number.isFinite(offset) || offset <= last || offset > 1 || (i === frames.length - 1 && offset !== 1)) {
				throw new RangeError('关键帧 offset 须从 0 递增到 1')
			}
			const to = properties(frame)
			const keys = Object.keys(to) as Property[]
			if (!keys.length || Object.keys(from).some(k => to[k as Property] === undefined)) {
				throw new RangeError('请为每个动画属性指定目标值')
			}
			const curve = curveFor(frame.ease ?? timing.ease, duration * (offset - last))
			list.forEach((target, j) => {
				validateTarget(target, keys)
				const base = start + j * stagger
				next.push({ target, from, to, curve, start: base + duration * last, end: base + duration * offset })
			})
			from = to
			last = offset
		}
		cursor = Math.max(cursor, milliseconds(start + duration + (list.length - 1) * stagger))
		clips.push(...next)
		return api
	}

	const api: Timeline = {
		get duration() { return cursor },
		set: (target: Targets, props: MotionProps, at) => add(target, [{}, props], { duration: 0 }, at),
		to: (target, to, at) => add(target, [{}, to], to, at),
		fromTo: (target, from, to, at) => add(target, [from, to], to, at),
		keyframes: (target, frames, timing = {}, at) => add(target, frames, timing, at),
		play() {
			const plan = compile(clips, cursor, options)
			return submit(plan)
		}
	}
	return api
}
