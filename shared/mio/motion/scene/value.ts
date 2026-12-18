import { cleanup } from '../core/ownership'
import type { Clock } from '../core/clock'
import { curveFor } from '../core/easing'
import { Expression, finite } from './expression'
import { describeTrack, stationary, type SceneTrack } from './scene-plan'
import { milliseconds, sample, velocity, type Track } from '../core/timeline'
import type { MotionValue, MotionValueOptions, MotionValueSnapshot, Playback, PlaybackState, Spring, NativePath } from '../types'

type Render = (now: number) => void

/** 一个输入只能归一组平台时钟所有。第二个观察者挂载前整组迁回通用时钟。 */
export interface SceneClock {
	readonly path: 'web' | NativePath
	readonly origin: 'web-animation' | 'native-frame'
	inspect(now: number): boolean
	refresh(now: number): void
	submit(now: number): void
	fallback(reason: string): void
}

interface Driver {
	/** 本轮进入运行队列的顺序，恢复播放时排到队尾。 */
	id: number
	fallback(message: string): void
	pack(now: number): SceneTrack
	align(position: number, now: number): void
	route(): void
	settle(now: number): void
	handle: Playback
	at(now: number): number
	snapshot(now: number): MotionValueSnapshot
	advance(now: number, dirty: Set<Render>, after: (() => void)[]): void
}

export class Source {
	peer: SceneClock | null = null
	scriptReason: string | null = null
	readonly observers = new Set<Render>()
	private projected = false
	current: number
	job: Driver | null = null

	constructor(initial: number) { this.current = finite(initial) }

	at(now: number) { return this.job ? this.job.at(now) : this.current }

	// 两帧间新挂载的场景可能先呈现了轨迹上的位置，下一次复位仍须通知它。
	forScene(now: number) {
		const value = this.at(now)
		if (value !== this.current) this.projected = true
		return value
	}

	inspect(now: number): MotionValueSnapshot {
		return this.job ? this.job.snapshot(now) : {
			value: this.current, velocity: 0, target: null, phase: 'idle', remaining: 0, timestamp: now, source: 'trajectory'
		}
	}

	snapshot(now: number): MotionValueSnapshot {
		const native = this.peer?.inspect(now)
		const frame = this.inspect(now)
		return native && this.peer ? { ...frame, source: this.peer.origin } : frame
	}

	update(next: number, now: number, dirty?: Set<Render>) {
		if (this.peer) {
			// 换目标、暂停、反向等都可能保留相同的数值，但改变了后续播放。
			this.current = finite(next)
			this.peer.submit(now)
			return
		}
		if (!this.projected && this.current === next) return
		this.projected = false
		this.current = finite(next)
		if (dirty) {
			for (const render of this.observers) dirty.add(render)
		} else {
			for (const render of Array.from(this.observers)) render(now)
		}
	}
}

/** 同实例共用一条帧订阅。先推进所有输入，再更新依赖它们的场景，最后结算完成事件。 */
export function valueScope(clock: Clock, forced: boolean, disposing: () => boolean) {
	const sources = new WeakMap<MotionValue, Source>()
	const active = new Set<Driver>()
	const running = new Set<Driver>()
	const reason = forced ? '已指定兼容实现' : '共享运动值使用通用时钟'
	let sequence = 0
	let unsubscribe: (() => void) | null = null

	function schedule() {
		if (!running.size) {
			unsubscribe?.()
			unsubscribe = null
		} else if (!unsubscribe) {
			const dirty = new Set<Render>()
			const after: (() => void)[] = []
			const off = clock.subscribe(now => {
				if (off !== unsubscribe) return
				try {
					for (const job of running) job.advance(now, dirty, after)
					for (const render of dirty) render(now)
					for (const settle of after) settle()
				} finally {
					dirty.clear()
					after.length = 0
				}
			})
			unsubscribe = off
		}
	}

	function resolve(input: MotionValue): Source {
		const source = sources.get(input)
		if (!source) throw new TypeError('运动值须由同一 Motion 实例创建')
		return source
	}

	// 只把不可扩展的句柄交给调用方，避免响应式容器代理身份或跟踪内部帧状态。
	class Value extends Expression implements MotionValue {
		get value(): number { return resolve(this).at(clock.now()) }
		get velocity(): number { return resolve(this).inspect(clock.now()).velocity }
		get target(): number | null { return resolve(this).inspect(clock.now()).target }
		async snapshot(): Promise<MotionValueSnapshot> { return resolve(this).snapshot(clock.now()) }
		stop() { resolve(this).job?.handle.cancel() }
		set(next: number) {
			finite(next)
			const source = resolve(this)
			const stamp = clock.now()
			source.peer?.refresh(stamp)
			const previous = source.job
			source.job = null
			try { source.update(next, stamp) } finally { previous?.handle.cancel() }
		}
		to(target: number, options: MotionValueOptions = {}): Playback {
			return drive(resolve(this), finite(target), options)
		}
		spring(target: number, options: Spring & Omit<MotionValueOptions, 'ease'>): Playback {
			const { stiffness, damping, velocity, ...timing } = options
			return this.to(target, { ...timing, ease: { stiffness, damping, velocity } })
		}
	}

	// 单值只占一条数值轨道。播放句柄控制本轮时序，写入权由实际绑定节点的场景持有。
	function drive(input: Source, target: number, options: MotionValueOptions): Playback {
		const start = milliseconds(options.delay ?? 0)
		const length = milliseconds(options.duration ?? 300)
		const duration = milliseconds(start + length)
		const curve = curveFor(options.ease, length)
		const now = clock.now()
		input.peer?.refresh(now)
		const from = input.at(now)
		const span = { start, end: duration, from, to: target, curve }
		const track: Track = { key: 'value', implicit: false, spans: [span] }
		let native = input.peer?.path
		let fallback: string | null = null
		let state: PlaybackState = 'running'
		let position = 0, started = now, direction = 1
		let error: string | null = null
		let sampled = -1, result = from

		function time(stamp: number) {
			if (state !== 'running') return position
			return Math.max(0, Math.min(duration, position + direction * Math.max(0, stamp - started)))
		}

		function read(t: number) {
			if (sampled !== t) {
				result = finite(sample(track, t))
				sampled = t
			}
			return result
		}

		function remaining(t: number) {
			return direction === 1 ? duration - t : t
		}

		function remove(next: PlaybackState) {
			if (!active.delete(job)) return false
			state = next
			running.delete(job)
			if (input.job === job) input.job = null
			schedule()
			return true
		}

		function close(next: PlaybackState) {
			if (!remove(next)) return
			if (next === 'finished') options.onComplete?.()
			else if (next === 'cancelled') options.onCancel?.()
			else options.onError?.(error!)
		}

		function fail(cause: unknown) {
			error = String(cause)
			close('failed')
		}

		function run() {
			native = input.peer?.path
			if (native) running.delete(job)
			else running.add(job)
			try { schedule() } catch (cause) { fail(cause) }
		}

		function seek(t: number, stamp: number) {
			position = t
			started = stamp
			input.update(read(t), stamp)
			if (state === 'running' && remaining(position) === 0) close('finished')
		}

		const handle: Playback = {
			get state() { return state },
			get time() { return time(clock.now()) },
			duration,
			get path() { return !duration ? 'instant' : native ?? 'script' },
			get reason() { return error ?? (duration && !native ? fallback ?? reason : null) },
			pause() {
				if (state !== 'running') return
				const stamp = clock.now()
				if (input.job === job) input.peer?.refresh(stamp)
				position = time(stamp)
				state = 'paused'
				running.delete(job)
				schedule()
				input.update(read(position), stamp)
			},
			resume() {
				if (state !== 'paused') return
				started = clock.now()
				input.peer?.refresh(started)
				job.id = ++sequence
				state = 'running'
				if (remaining(position)) {
					run()
					input.peer?.submit(started)
				}
				else handle.finish()
			},
			reverse() {
				if (input.job !== job) return
				const stamp = clock.now()
				input.peer?.refresh(stamp)
				const t = time(stamp)
				direction *= -1
				seek(t, stamp)
			},
			seek(ms) {
				if (input.job !== job) return
				const stamp = clock.now()
				input.peer?.refresh(stamp)
				seek(Math.max(0, Math.min(duration, finite(ms))), stamp)
			},
			cancel() {
				if (!active.has(job)) return
				const stamp = clock.now()
				if (input.job === job) input.peer?.refresh(stamp)
				position = time(stamp)
				started = stamp
				if (input.job === job) {
					if (input.peer) input.job = null
					input.update(read(position), stamp)
				}
				close('cancelled')
			},
			finish() {
				if (input.job !== job) return
				const stamp = clock.now()
				input.peer?.refresh(stamp)
				position = direction === 1 ? duration : 0
				started = stamp
				input.update(direction === 1 ? target : from, stamp)
				if (!remaining(position)) close('finished')
			}
		}

		const job: Driver = {
			id: ++sequence, handle,
			fallback(message) {
				if (forced || fallback || !duration || input.job !== job) return
				fallback = message
				options.onFallback?.(message)
			},
			route() {
				native = input.peer?.path
				if (native) fallback = null
				if (state === 'running') run()
			},
			pack(stamp) {
				const t = time(stamp)
				return state === 'running' && remaining(t) ?
					describeTrack(track, read(t), t, duration, direction) : stationary(read(t))
			},
			align(t, stamp) {
				if (state !== 'running') return
				position = Math.max(0, Math.min(duration, t))
				started = stamp
				input.current = read(position)
			},
			settle(stamp) {
				if (input.job !== job || state !== 'running' || remaining(time(stamp))) return
				position = time(stamp)
				input.current = read(position)
				close('finished')
			},
			at: stamp => read(time(stamp)),
			snapshot(stamp) {
				const t = time(stamp)
				return {
					value: read(t),
					velocity: state === 'paused' || !remaining(t) ? 0 : direction * velocity(track, t),
					target: direction === 1 ? target : from,
					phase: state === 'paused' ? 'paused' : t < start ? 'delayed' : 'running',
					remaining: remaining(t), timestamp: stamp, source: 'trajectory'
				}
			},
			advance(stamp, dirty, after) {
				const t = time(stamp)
				try {
					input.update(read(t), stamp, dirty)
				} catch (cause) {
					after.push(() => fail(cause))
					return
				}
				if (!remaining(t)) after.push(() => {
					// 阈值回调可能已替换、跳转或反播本轮任务。
					if (state !== 'running' || remaining(time(stamp))) return
					position = t
					close('finished')
				})
			}
		}

		if (disposing()) {
			state = 'cancelled'
			return handle
		}
		const previous = input.job
		input.job = job
		active.add(job)
		try {
			previous?.handle.cancel()
			if (input.job !== job) return handle
			if (!duration) handle.finish()
			else {
				input.update(from, now)
				if (input.job === job && state === 'running') run()
				if (!input.peer) job.fallback(input.scriptReason ?? reason)
			}
			return handle
		} catch (cause) {
			// 启动失败只清理本轮。回调中已经接管的下一轮仍持有自己的输入与时钟。
			if (input.job === job && remove('failed') && input.peer) input.update(from, now)
			throw cause
		}
	}

	return {
		reason, resolve,
		value(initial: number): MotionValue {
			const input = Object.freeze(new Value())
			sources.set(input, new Source(initial))
			return input
		},
		dispose() {
			cleanup(Array.from(active, job => job.handle.cancel))
		}
	}
}
