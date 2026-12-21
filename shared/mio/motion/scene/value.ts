import { cleanup } from '../core/ownership'
import type { Clock } from '../core/clock'
import { curveFor } from '../core/easing'
import { Expression, finite } from './expression'
import { describeSpans, stationary, type SceneTrack } from './scene-plan'
import { milliseconds, sample, velocity, type Track } from '../core/timeline'
import type { Motion, MotionValue, MotionValueOptions, MotionValueSnapshot, Playback, PlaybackState, Spring } from '../types'
import { Source, type Driver } from './value-source'
import { valueScheduler } from './value-scheduler'
import { valueBatches } from './value-batch'

/** 创建运动值与播放句柄。平台接管和脚本调度共用同一条轨道。 */
export function valueScope(fx: Motion, clock: Clock, forced: boolean, disposing: () => boolean) {
	const batch = valueBatches(fx, clock)
	const sources = new WeakMap<MotionValue, Source>()
	const active = new Set<Driver>()
	const scheduler = valueScheduler(clock)
	const reason = forced ? '已指定兼容实现' : '共享运动值使用通用时钟'
	let sequence = 0

	function resolve(input: MotionValue): Source {
		const source = sources.get(input)
		if (!source) throw new TypeError('运动值须由同一 Motion 实例创建')
		return source
	}

	// 只把不可扩展的句柄交给调用方，避免响应式容器代理身份或跟踪内部帧状态。
	class Value extends Expression implements MotionValue {
		get value(): number { return resolve(this).at(batch.now()) }
		get velocity(): number { return resolve(this).job?.velocityAt(batch.now()) ?? 0 }
		get target(): number | null { return resolve(this).job?.target() ?? null }
		async snapshot(): Promise<MotionValueSnapshot> { return resolve(this).snapshot(clock.now()) }
		stop() { resolve(this).job?.handle.cancel() }
		set(next: number) {
			finite(next)
			const source = resolve(this)
			if (source.unchanged(next)) return
			const stamp = batch.now()
			batch.refresh(source.peer, stamp)
			const previous = source.job
			source.job = null
			try { source.update(next, stamp, batch.dirty) } finally { previous?.handle.cancel() }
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
		const now = batch.now()
		batch.refresh(input.peer, now)
		const from = input.at(now)
		const span = { start, end: duration, from, to: target, curve }
		const track: Track = { key: 'value', implicit: false, spans: [span] }
		let native = input.peer?.path
		let fallback: string | null = null
		let state: PlaybackState = 'running'
		let position = 0, started = now, direction = 1
		let error: string | null = null
		let sampled = -1, result = from
		// 只在首次交给平台时编码曲线，换向、跳转与其他输入的命令复用同一条不可变轨道。
		let spans: SceneTrack['spans'] | undefined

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

		/** 单独读速度时不构造快照，读取目标时也无需对曲线求导。 */
		function speed(t: number) {
			return state === 'paused' || !remaining(t) ? 0 : direction * velocity(track, t)
		}

		function nextChange(t: number, stamp: number) {
			if (from === target || (direction < 0 && (t < start || (t === start && length > 0)))) return stamp + remaining(t)
			return direction > 0 && t < start ? stamp + start - t : 0
		}

		function remove(next: PlaybackState) {
			if (!active.delete(job)) return false
			state = next
			if (input.job === job) input.job = null
			scheduler.stop(job)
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
			if (native) return scheduler.stop(job)
			job.wakeAt = nextChange(position, started)
			scheduler.run(job)
		}

		function seek(t: number, stamp: number) {
			position = t
			started = stamp
			input.update(read(t), stamp, batch.dirty)
			if (state === 'running' && remaining(position) === 0) close('finished')
			else if (state === 'running' && !input.peer) run()
		}

		const handle: Playback = {
			get state() { return state },
			get time() { return time(batch.now()) },
			duration,
			get path() { return !duration ? 'instant' : native ?? 'script' },
			get reason() { return error ?? (duration && !native ? fallback ?? reason : null) },
			pause() {
				if (state !== 'running') return
				const stamp = batch.now()
				if (input.job === job) batch.refresh(input.peer, stamp)
				position = time(stamp)
				state = 'paused'
				scheduler.stop(job)
				input.update(read(position), stamp, batch.dirty)
			},
			resume() {
				if (state !== 'paused') return
				started = batch.now()
				batch.refresh(input.peer, started)
				job.id = ++sequence
				state = 'running'
				if (remaining(position)) {
					run()
					if (input.peer) input.update(read(position), started, batch.dirty)
				}
				else handle.finish()
			},
			reverse() {
				if (input.job !== job) return
				const stamp = batch.now()
				batch.refresh(input.peer, stamp)
				const t = time(stamp)
				direction *= -1
				seek(t, stamp)
			},
			seek(ms) {
				if (input.job !== job) return
				const stamp = batch.now()
				batch.refresh(input.peer, stamp)
				seek(Math.max(0, Math.min(duration, finite(ms))), stamp)
			},
			cancel() {
				if (!active.has(job)) return
				const stamp = batch.now()
				if (input.job === job) batch.refresh(input.peer, stamp)
				position = time(stamp)
				started = stamp
				if (input.job === job) {
					if (input.peer) input.job = null
					input.update(read(position), stamp, batch.dirty)
				}
				close('cancelled')
			},
			finish() {
				if (input.job !== job) return
				const stamp = batch.now()
				batch.refresh(input.peer, stamp)
				position = direction === 1 ? duration : 0
				started = stamp
				input.update(direction === 1 ? target : from, stamp, batch.dirty)
				if (!remaining(position)) close('finished')
			}
		}

		const job: Driver = {
			id: ++sequence, handle, fail, wakeAt: 0,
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
				const value = read(t)
				if (state !== 'running' || !remaining(t)) return stationary(value)
				spans ??= describeSpans(track)
				return { value, position: t, duration, direction, spans }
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
			target: () => direction === 1 ? target : from,
			velocityAt: stamp => speed(time(stamp)),
			snapshot(stamp) {
				const t = time(stamp)
				return {
					value: read(t),
					velocity: speed(t), target: job.target(),
					phase: state === 'paused' ? 'paused' : t < start ? 'delayed' : 'running',
					remaining: remaining(t), timestamp: stamp, source: 'trajectory'
				}
			},
			advance(stamp, dirty, after) {
				const t = time(stamp)
				job.wakeAt = nextChange(t, stamp)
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
				input.update(from, now, batch.dirty)
				if (input.job === job && state === 'running') run()
				if (!input.peer) job.fallback(input.scriptReason ?? reason)
			}
			return handle
		} catch (cause) {
			// 启动失败只清理本轮。回调中已经接管的下一轮仍持有自己的输入与时钟。
			if (input.job === job && remove('failed') && input.peer) input.update(from, now, batch.dirty)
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
