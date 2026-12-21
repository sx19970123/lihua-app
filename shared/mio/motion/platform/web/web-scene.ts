import { MIN_SLEEP } from '../../core/clock'
import { write, type Values } from '../../core/properties'
import { stationary, type AttachScene } from '../../scene/scene-plan'
import { eventInputs, keyframes, sampler } from './web-sampling'

/** 中途可以折返，不能只比较首尾两帧。 */
function changes(points: Keyframe[]) {
	const first = points[0]
	for (let i = 1; i < points.length; i++) {
		if (points[i].transform !== first.transform || points[i].opacity !== first.opacity) return true
	}
	return false
}

/** 浏览器持有样式时间线，脚本只在输入变化、跨档或轨道到站时介入。 */
export const attachWebScene: AttachScene = (targets, plan, notify, clock) => {
	const elements = targets as unknown as Element[]
	if (!elements.length || elements.some(node => typeof node.animate !== 'function' ||
		node.ownerDocument !== elements[0].ownerDocument)) return '联动节点需要同一个文档中的 Web Animations'
	// 不把条件跳变平滑成过渡，也不跳过除零检查。事件本身可以在浏览器时间线上按帧判断。
	if (plan.code.some(i => i.op === 'when' || (i.op === 'div' &&
		(plan.code[i.args[1]].op !== 'constant' || plan.code[i.args[1]].args[0] === 0)))) {
		return '条件切换或动态除数使用通用时钟'
	}
	const animations: Animation[] = []
	let off: (() => void) | null = null
	let revision = 0, ended = false, start: number | null = null, last = 0
	const watched = eventInputs(plan)
	const still = sampler(plan, plan.inputs.map(stationary), watched)
	const frames: Values[] = []
	let run = still
	// 先撤销回调，再移除动画，避免取消消息误伤接管的下一轮。
	function stop() {
		off?.()
		off = null
		for (const item of animations) {
			item.onfinish = item.oncancel = null
			item.cancel()
		}
		animations.length = 0
	}
	// 优先取正在呈现的动画进度，文档时间只用来补齐首帧和取消时的空档。
	function elapsed() {
		if (!animations.length) return last
		for (const item of animations) {
			const ms = item.currentTime
			if (typeof ms === 'number' && Number.isFinite(ms)) {
				last = Math.max(0, Math.min(ms, run.duration))
				return last
			}
		}
		const now = elements[0].ownerDocument?.timeline?.currentTime
		if (start == null || typeof now !== 'number' || !Number.isFinite(now)) return null
		last = Math.max(0, Math.min(now - start, run.duration))
		return last
	}
	// 所有目标通过检查后再提交，重入命令可以接管剩余写入。
	function paint(ms: number, force = true) {
		const turn = revision
		run.pose(ms, frames)
		for (const node of targets) if (node.isConnected === false) throw new Error('联动目标节点已卸载')
		for (let i = 0; i < frames.length && turn === revision && !ended; i++) {
			write(targets[i], frames[i], force, plan.layers[i].bindings)
		}
	}
	// 显式读取与收尾都需要独立的通知快照。
	function frame(ms: number) {
		return { revision, positions: run.positions(ms), events: run.events(ms) }
	}
	paint(0)
	return {
		path: 'web',
		update(id, tracks) {
			if (ended) return false
			stop()
			revision = id
			last = 0
			// 静止输入只变数值，沿用原表达式和工作区，避免为每次 set 重新准备时间线。
			if (tracks.every(track => !track.direction)) {
				for (let i = 0; i < tracks.length; i++) still.tracks[i] = tracks[i]
				run = still
				paint(0, false)
				return true
			}
			run = sampler(plan, tracks, watched)
			const { duration } = run
			if (!duration) { paint(0); return true }
			const points = keyframes(plan, run)
			let events = run.events(0), previous = 0
			const origin = elements[0].ownerDocument?.timeline?.currentTime
			start = typeof origin === 'number' && Number.isFinite(origin) ? origin : null
			// 保留最后一次求值成功的状态供上层清理。
			function abort(error: unknown) {
				if (ended || revision !== id) return
				// 条件求值也可能溢出。此时不能再次求值或提交异常帧。
				last = previous
				stop()
				notify({ revision, positions: run.positions(previous), events, error: String(error) })
			}
			// 浏览器中断时从当前进度接续，自然到站时提交终态。
			function report(cancel: boolean) {
				if (ended || revision !== id || !animations.length) return
				// cancel 会清掉 currentTime。整组取消且文档也不活跃时，从最后一次有效读数接回。
				const ms = cancel ? elapsed() ?? last : duration
				if (targets.some(n => n.isConnected === false)) return abort('联动目标节点已卸载')
				let next
				try {
					next = frame(ms)
					if (!cancel) paint(ms, false)
				} catch (error) { return abort(error) }
				// 宿主写入回调可能同步提交了下一批动画，旧批次只能清理自己。
				if (ended || revision !== id) return
				last = ms
				stop()
				notify(cancel ? { ...next, fallback: '浏览器中断了联动' } : next)
			}
			let pending = elements.length
			let sampled = false
			for (let i = 0; i < elements.length; i++) {
				// 静止层只同步一次姿态。整组都不动时保留最后一条时间线，用于计时和完成回调。
				if (pending > 1 && !changes(points[i])) {
					if (!sampled) { run.pose(0, frames); sampled = true }
					if (targets[i].isConnected === false) throw new Error('联动目标节点已卸载')
					write(targets[i], frames[i], false, plan.layers[i].bindings)
					if (ended || revision !== id) return true
					pending--
					continue
				}
				const item = elements[i].animate(points[i], { duration, fill: 'both', easing: 'linear' })
				if (!item || typeof item.cancel !== 'function') return false
				animations.push(item)
				if (start != null) item.startTime = start
				item.onfinish = () => { if (--pending === 0) report(false) }
				item.oncancel = () => report(true)
			}
			// 样式全程交给浏览器。阈值只在输入变化时逐帧判断，中间到站只需一次唤醒。
			function observe(ms: number) {
				let next = duration
				for (const end of run.ends) if (end > ms) next = Math.min(next, end)
				if (events.length) {
					for (const change of run.eventChanges) {
						if (change.end <= ms) continue
						next = Math.min(next, change.start)
						break
					}
				}
				if (next >= duration) {
					off?.()
					off = null
				} else if (clock.wake && next - ms >= MIN_SLEEP) {
					off?.()
					off = clock.wake(next - ms, () => {
						if (ended || revision !== id || !animations.length) return
						off = null
						check()
					})
				} else if (!off) off = clock.subscribe(check)
			}
			// 只有跨档或某条轨道到站时，才为场景生成通知。
			function check() {
				if (ended || revision !== id || !animations.length) return
				const ms = elapsed()
				if (ms == null) {
					if (!off) off = clock.subscribe(check)
					return
				}
				observe(ms)
				if (ms >= duration) return
				let next: typeof events
				try { next = events.length ? run.events(ms, events) : events } catch (error) { return abort(error) }
				let changed = next !== events
				if (!changed) for (const end of run.ends) {
					if (end > previous && end <= ms) { changed = true; break }
				}
				previous = ms
				events = next
				if (!changed) return
				try { notify({ revision, positions: run.positions(ms), events }) } catch (error) {
					// 共享时钟会移除抛错的订阅。短轨道的完成回调失败不能让其余轨道漏掉越界。
					if (!ended && revision === id && animations.length) {
						off?.()
						off = null
						observe(ms)
					}
					throw error
				}
			}
			observe(0)
			return true
		},
		read() {
			const ms = elapsed()
			return ms == null ? null : frame(ms)
		},
		dispose() { ended = true; stop() }
	}
}
