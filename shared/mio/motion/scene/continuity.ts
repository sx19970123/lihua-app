import { linkedTracks, type TrackLayers } from './linked-tracks'
import { sample, spanAt, velocity, type Span, type Track } from '../core/timeline'
import type { Motion, MotionEffect, Playback } from '../types'

/** 组件预设描述单次动作，限速使用运动值单位/秒和原曲线的峰值斜率。 */
export interface TransitionProfile {
	duration: number
	parameters?: number[]
	ease(time: number): number
	limit?: { speed: number, peak: number }
}

/** 在同一时刻接续标量轨道。未改目标的轴继续原曲线，每个新目标最多保留制动和收尾两段。 */
export function retarget(previous: Track | undefined, time: number, initial: number, to: number,
	profile: TransitionProfile): Track {
	const last = previous?.spans[previous.spans.length - 1]
	if (previous && last?.to === to) return previous
	const from = previous ? sample(previous, time) : initial
	const speed = previous ? velocity(previous, time) / 1000 : 0
	const { duration, ease, limit } = profile
	const maximum = limit ? limit.speed / 1000 : Infinity
	// 轨迹在目标附近可能有浮点尾差。回到当前位置时也要消化已有速度。
	const deltaToTarget = to - from
	const distance = Math.abs(deltaToTarget) < 1e-9 ? 0 : Math.abs(deltaToTarget)
	const spans: Span[] = []
	const track: Track = { key: 'value', implicit: false, spans }
	if (speed === 0) {
		const length = distance ? Math.max(duration, (limit?.peak ?? 1) * distance / maximum) : 0
		spans.push({ from, to, start: time, end: time + length, curve: { bezier: null, parameters: profile.parameters, initialVelocity: 0, at: ease } })
		return track
	}

	let start = time
	let origin = from
	let slope = speed
	if ((!distance || deltaToTarget * speed < 0) && previous) {
		const span = spanAt(previous, time)
		const rate = Math.abs(speed)
		const travel = Math.abs(span.to - span.from)
		// 匀减速到零。低速缩短制动，前冲限制在回程的 35% 内，且不越过原来的终点。
		const brake = Math.min(64, duration / 4, rate * duration * duration / (8 * travel),
			.7 * (distance || travel) / rate, 2 * Math.abs(span.to - from) / rate)
		start += brake
		origin += speed * brake / 2
		slope = 0
		if (brake > 0) spans.push({
			from, to: origin, start: time, end: start,
			curve: { bezier: null, parameters: [6], initialVelocity: 2000 / brake, at: t => t * (2 - t) }
		})
	}

	// 三次 Hermite 收尾，终速为零。初始归一化斜率限制在 [0, 2]，峰值不超过 max(1.5, 初始斜率)。
	const delta = to - origin
	const length = Math.min(Math.max(duration - (start - time), 1.5 * Math.abs(delta) / maximum),
		slope ? 2 * delta / slope : Infinity)
	const tangent = delta ? slope * length / delta : 0
	spans.push({
		from: origin, to, start, end: start + length,
		curve: {
			bezier: null, parameters: [7, tangent], initialVelocity: delta ? slope * 1000 / delta : 0,
			at: t => t * t * (3 - 2 * t) + tangent * t * (1 - t) * (1 - t)
		}
	})
	return track
}

/** 整组在最近提交的同一帧重新定向。依赖布局的动作继续共用一个脚本效果。 */
export function continuousMotion<T extends Record<string, number>>(fx: Motion, initial: T, draw: (frame: T) => void,
	layout?: TrackLayers<T>) {
	const keys = Object.keys(initial) as (keyof T)[]
	const tracks = new Map<keyof T, Track>()
	let resting = initial
	let job: Playback | null = null
	let effect: MotionEffect | null = null
	let native: ReturnType<typeof linkedTracks<T>> = null
	let elapsed = 0
	let first = true

	function at(time: number) {
		const frame = { ...resting }
		for (const [key, track] of tracks) frame[key] = sample(track, time) as T[keyof T]
		return frame
	}

	function read() {
		if (native) elapsed = native.time()
		return { time: elapsed, frame: at(elapsed) }
	}

	function stop() {
		job?.cancel()
		job = null
		native?.dispose()
		native = null
	}

	function script(time: number, end: number, done: () => void) {
		effect ??= fx.effect(time, stamp => {
			elapsed = stamp
			draw(at(stamp))
		})
		const next = fx.to(effect, { value: end, duration: end - time, ease: 'linear', onComplete: done })
		if (next.state === 'running') job = next
	}

	function to(target: T, profile: TransitionProfile, overrides: Partial<Record<keyof T, TransitionProfile>>,
		done: () => void, captured?: number) {
		job?.cancel()
		job = null
		const time = captured ?? (native ? read().time : elapsed)
		let end = time
		for (const key of keys) {
			const previous = tracks.get(key)
			if (!previous && resting[key] === target[key]) continue
			const track = retarget(previous, time, resting[key], target[key], overrides[key] ?? profile)
			const until = track.spans[track.spans.length - 1].end
			if (until > time) tracks.set(key, track)
			else tracks.delete(key)
			end = Math.max(end, until)
		}
		resting = target
		const start = first
		first = false
		try {
			if (start && layout?.accept(target) && end > time) native = linkedTracks(fx, initial, layout, stop)
			if (native?.play(target, tracks, time, end, last => {
				native = null
				elapsed = last
				if (last === end) done()
				else script(last, end, done)
			})) return
		} catch { /* 宿主或曲线不可用，整组由脚本继续 */ }
		stop()
		script(time, end, done)
	}

	return { to, stop, read, get native() { return !!native } }
}
