import { MIN_SLEEP, type Clock } from '../core/clock'
import { cleanup } from '../core/ownership'
import type { Driver, Render } from './value-source'

/** 一个实例共用一条脚本时钟。先推进所有输入，再提交受影响的场景，最后交付完成事件。 */
export function valueScheduler(clock: Clock) {
	const running = new Set<Driver>()
	let unsubscribe: (() => void) | null = null
	let wakeAt = 0
	let flushing = false
	const dirty = new Set<Render>()
	const after: (() => void)[] = []

	/** 推进期间的改目标、暂停和取消只改队列，帧尾统一决定是否继续订阅。 */
	function advance(now: number) {
		flushing = true
		try {
			for (const job of running) if (job.wakeAt <= now) job.advance(now, dirty, after)
			let failure: { cause: unknown } | undefined
			for (const render of dirty) {
				try { render(now) } catch (cause) { failure ??= { cause } }
			}
			if (after.length) {
				try { cleanup(after) } catch (cause) { failure ??= { cause } }
			}
			if (failure) throw failure.cause
		} catch (cause) {
			// 时钟会移除抛错的订阅，仍在运行的其他输入需要独立续订。
			unsubscribe?.()
			unsubscribe = null
			throw cause
		} finally {
			dirty.clear()
			after.length = 0
			flushing = false
			schedule()
		}
	}

	// 同一组只等待最早到期的输入。其他输入仍在运动时，跳过尚未到期的轨道。
	function schedule() {
		if (flushing) return
		if (!running.size) {
			unsubscribe?.()
			unsubscribe = null
			return
		}
		let next = Infinity
		for (const job of running) {
			next = Math.min(next, job.wakeAt)
			if (!next) break
		}
		if (unsubscribe && next === wakeAt) return
		const ms = next ? next - clock.now() : 0
		const due = clock.wake && ms >= MIN_SLEEP ? next : 0
		if (unsubscribe && due === wakeAt) return
		wakeAt = due
		if (unsubscribe) {
			unsubscribe()
			unsubscribe = null
		}
		function tick(now: number) {
			if (off !== unsubscribe) return
			if (wakeAt) unsubscribe = null
			advance(now)
		}
		let off: () => void
		try {
			off = wakeAt ? clock.wake!(ms, tick) : clock.subscribe(tick)
			unsubscribe = off
		} catch (cause) {
			// 只清理丢失时钟的这一批。错误回调可以立即新建任务，也能暂停、恢复另一个输入。
			const failed = Array.from(running, job => {
				const id = job.id
				return () => {
					if (job.id === id && job.handle.state === 'running') job.fail(cause)
				}
			})
			running.clear()
			cleanup(failed)
		}
	}

	return {
		run(job: Driver) {
			running.add(job)
			schedule()
		},
		stop(job: Driver) {
			if (running.delete(job)) schedule()
		}
	}
}
