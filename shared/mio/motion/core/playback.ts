import { activity } from './activity'
import { MIN_SLEEP, type Clock } from './clock'
import type { Backend } from './engine'
import { claim, release } from './ownership'
import { isEffect, write } from './properties'
import { channels, rebase, sample, type Plan } from './timeline'
import type { ExecutionPath, Playback, PlaybackOptions, PlaybackState } from '../types'

export interface Stop {
	(): void
	/** 本次提交实际已过的毫秒数，包含首次等待，不含轨道偏移。 */
	elapsed?(): number | undefined
}

/** 返回释放函数，或给出本次整组不能接管的原因。结束通知只接受当前轮次。 */
export type Submit = (plan: Plan, position: number, backwards: boolean,
	end: (error?: string) => void, startDelay?: number) => Stop | string

export function cycleTime(plan: Plan, position: number): number {
	const d = plan.duration
	if (d === 0) return 0
	if (plan.repeat !== -1 && position >= d * (plan.repeat + 1)) {
		return plan.yoyo && plan.repeat % 2 ? 0 : d
	}
	const i = Math.floor(position / d)
	const t = position - i * d
	return plan.yoyo && i % 2 ? d - t : t
}

export function play(plan: Plan, options: PlaybackOptions, active: Set<Playback>, clock: Clock,
	backend: Backend | undefined, forced: boolean, disposing: boolean, startDelay = 0): Playback {
	const { duration, repeat } = plan
	const limit = repeat === -1 ? Infinity : duration * (repeat + 1)
	const claims = plan.nodes.map(node => ({ target: node.target, keys: channels(node) }))
	let position = Math.min(limit, Math.max(0, -startDelay))
	let initialWait = Math.max(0, startDelay)
	let backwards = false
	let started = 0
	let revision = 0
	let state: PlaybackState = 'running'
	let path: ExecutionPath = duration ? 'script' : 'instant'
	let reason: string | null = null
	let stop: Stop | null = null
	let ready = false
	let sampled = 0
	let schedule: ReturnType<typeof activity> | undefined
	let waiting = false

	function absolute(now: number) {
		if (state !== 'running') return position
		const elapsed = Math.max(0, now - started - initialWait)
		const value = position + (backwards ? -elapsed : elapsed)
		return repeat < 0 ? value : Math.max(0, Math.min(limit, value))
	}

	function detach() {
		revision++
		const old = stop
		stop = null
		waiting = false
		old?.()
	}

	function remove(next: PlaybackState) {
		if (!active.delete(handle)) return false
		state = next
		try { detach() } finally { release(handle, claims) }
		return true
	}

	function close(next: PlaybackState) {
		if (!remove(next)) return
		if (next === 'finished') options.onComplete?.()
		else if (next === 'cancelled') options.onCancel?.()
		else if (next === 'failed') options.onError?.(reason!)
	}

	function render(at: number, force = false, t = cycleTime(plan, at), changedOnly = false) {
		const turn = revision
		const batch = changedOnly && plan.nodes.length > 1 ? schedule : undefined
		const last = batch ? cycleTime(plan, sampled) : t
		const lo = Math.min(last, t), hi = Math.max(last, t)
		sampled = at
		try {
			for (let i = batch ? batch.first(lo) : 0; i < plan.nodes.length; i++) {
				if (batch) {
					const range = batch.bounds[i]
					if (range.start > hi && batch.ordered) break
					if (range.start > hi || range.end <= lo) continue
				}
				const { target, tracks, frame } = plan.nodes[i]
				if (!isEffect(target) && target.isConnected === false) {
					close('cancelled')
					return false
				}
				for (const track of tracks) frame[track.key] = sample(track, t)
				write(target, frame, force, tracks, plan.translateUnit)
				if (revision !== turn) return false
			}
			return true
		} catch (error) {
			reason = String(error)
			close('failed')
			return false
		}
	}

	function finish() {
		if (!active.has(handle)) return
		detach()
		position = backwards ? 0 : limit
		if (repeat === -1) position = backwards ? 0 : duration
		const t = repeat === -1 ? position : cycleTime(plan, position)
		if (render(position, path !== 'script', t)) close('finished')
	}

	function tick(now: number) {
		const next = absolute(now)
		if (repeat >= 0 && (backwards ? next <= 0 : next >= limit)) finish()
		else {
			const t = cycleTime(plan, next)
			if (!render(next, false, t, true) || !schedule || schedule.continuous) return
			try { request(next, t) } catch (error) {
				reason = String(error)
				close('failed')
			}
		}
	}

	// 等待期间只保留一次唤醒。时间仍由 started 推算，迟到的通知直接追到当前相位。
	function request(at: number, t: number) {
		let delay = 0
		if (schedule?.constant) delay = repeat < 0 ? Infinity : backwards ? at : limit - at
		else if (schedule && !schedule.continuous) {
			const returning = plan.yoyo && Math.floor(at / duration) % 2 !== 0
			delay = schedule.wait(t, backwards !== returning)
		}
		// 平台回退、整组写入和同帧前序任务可能已消耗部分等待时间。
		if (clock.wake && delay >= MIN_SLEEP && delay !== Infinity) {
			const elapsed = (absolute(clock.now()) - at) * (backwards ? -1 : 1)
			delay -= Math.max(0, elapsed)
		}
		if (delay === Infinity || (clock.wake && delay >= MIN_SLEEP)) {
			stop?.()
			stop = null
			waiting = true
			const turn = ++revision
			if (delay !== Infinity) stop = clock.wake!(delay, now => {
				if (turn !== revision) return
				waiting = false
				stop = null
				tick(now)
			})
		} else if (!stop) {
			const turn = ++revision
			stop = clock.subscribe(now => {
				if (turn === revision) tick(now)
			})
		}
	}

	function script(why: string) {
		const changed = path !== 'script' || reason !== why
		path = 'script'
		reason = why
		try {
			if (schedule === undefined) schedule = activity(plan)
			if (initialWait > 0 && clock.now() < started + initialWait) waitForStart()
			else request(sampled, cycleTime(plan, sampled))
			if (!forced && changed) options.onFallback?.(why)
		} catch (cause) {
			// 回调可能在句柄返回前抛错。撤销订阅，不给调用方留下无法取消的循环。
			reason = String(cause)
			remove('failed')
			throw cause
		}
	}

	/** 首次等待独立于循环。按真实经过时间接续，暂停保留剩余等待。 */
	function waitForStart() {
		const turn = ++revision
		waiting = true
		/** 长延迟可能分多次唤醒，短延迟也可能因宿主时钟精度而提前。 */
		const wake = (now: number) => {
			if (turn !== revision) return
			const left = started + initialWait - now
			if (left > 0) {
				if (clock.wake) stop = clock.wake(left, wake)
				return
			}
			position = absolute(now)
			initialWait = 0
			detach()
			if (render(position)) start()
		}
		stop = clock.wake ? clock.wake(Math.max(0, started + initialWait - clock.now()), wake) : clock.subscribe(wake)
	}

	function start() {
		state = 'running'
		started = clock.now()
		if (repeat >= 0 && (backwards ? position <= 0 : position >= limit)) {
			finish()
			return
		}
		if (initialWait > 0 && (backend?.path !== 'web' || forced || reason)) {
			waitForStart()
			return
		}
		// 已回退的同一份计划在暂停、反向和跳转后继续使用通用时钟，避免反复探测旧基座。
		if (path === 'script' && reason) {
			script(reason)
			return
		}
		if (!backend || forced) {
			script(forced ? '已指定兼容实现' : '当前构建没有原生执行层')
			return
		}
		const turn = ++revision
		path = backend.path
		reason = null
		let result: Stop | string
		try {
			result = backend.submit(plan, position, backwards, error => {
				if (turn !== revision) return
				if (!error) {
					finish()
					return
				}
				// 撤销整组后按同一时间线的位置接续，避免回到起点。
				detach()
				if (render(absolute(clock.now()), true)) script(error)
			}, initialWait)
		} catch (error) {
			if (!active.has(handle)) throw error
			result = '平台提交失败 · ' + String(error)
		}
		if (revision !== turn) {
			if (typeof result === 'function') result()
			return
		}
		if (typeof result === 'string') script(result)
		else {
			// 准备复杂轨迹与解析视图的时间不计入已经播放的时长。
			started = clock.now()
			stop = result
		}
	}

	/** 交接前优先使用平台已显示的帧。撤销后平台可能已清空时间。 */
	function playbackNow() {
		const elapsed = stop?.elapsed?.()
		return elapsed == null ? clock.now() : started + elapsed
	}

	function freeze() {
		const now = playbackNow()
		position = absolute(now)
		initialWait = Math.max(0, initialWait - Math.max(0, now - started))
		state = 'paused'
		detach()
		return render(position, path !== 'script')
	}

	const handle: Playback = {
		get state() { return state },
		get reason() { return reason },
		get path() { return path },
		get duration() { return duration },
		get time() { return state === 'finished' && repeat === -1 ? position : cycleTime(plan, absolute(playbackNow())) },
		pause() {
			if (state === 'running') freeze()
		},
		resume() {
			if (state === 'paused') start()
		},
		reverse() {
			if (!active.has(handle)) return
			const running = state === 'running'
			if (running && !freeze()) return
			backwards = !backwards
			if (running) start()
		},
		seek(ms) {
			if (!active.has(handle)) return
			if (!Number.isFinite(ms)) throw new RangeError('跳转位置须为有限数')
			const running = state === 'running'
			detach()
			initialWait = 0
			position = Math.min(limit, Math.max(0, ms))
			if (render(position, path !== 'script') && running) start()
		},
		cancel() {
			if (!active.has(handle)) return
			if (ready && state === 'running' && path !== 'script' && !freeze()) return
			position = waiting ? absolute(clock.now()) : sampled
			close('cancelled')
		},
		finish
	}

	if (disposing) {
		state = 'cancelled'
		return handle
	}
	active.add(handle)
	try {
		const interrupted = claim(handle, claims)
		if (!active.has(handle)) return handle
		if (interrupted) rebase(plan)
	} catch (error) {
		active.delete(handle)
		release(handle, claims)
		throw error
	}
	ready = true
	if (position === limit) {
		if (render(position, true)) close('finished')
	} else if (render(position, true)) start()
	return handle
}
