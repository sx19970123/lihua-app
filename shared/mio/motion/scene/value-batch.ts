import type { Clock } from '../core/clock'
import type { Motion } from '../types'
import type { Render, SceneClock } from './value-source'

interface Batch {
	stamp: number
	peers: Set<SceneClock>
	dirty: Set<Render>
}

// 组件可以明确同一操作的更新边界。普通 set 仍同步提交，不能跨调用推迟阈值通知。
const scopes = new WeakMap<Motion, (change: () => void) => void>()

/** 只用于组件内部已知同时发生的多个输入命令。嵌套操作随最外层同步收尾。 */
export function batchValues(fx: Motion | null, change: () => void) {
	const collect = fx && scopes.get(fx)
	if (collect) collect(change)
	else change()
}

/** 每个实例独立收集变更。提交前取下本批，事件里的新命令按新时间执行。 */
export function valueBatches(fx: Motion, clock: Clock) {
	let current: Batch | undefined
	let spare: Batch | undefined
	scopes.set(fx, change => {
		if (current) return change()
		const stamp = clock.now()
		const batch = spare ?? { stamp, dirty: new Set<Render>(), peers: new Set<SceneClock>() }
		spare = undefined
		batch.stamp = stamp
		current = batch
		let failure: { cause: unknown } | undefined
		try { change() } catch (cause) { failure = { cause } }
		current = undefined
		for (const render of batch.dirty) {
			try { render(stamp) } catch (cause) { failure ??= { cause } }
		}
		// 回调可重入，完成提交后再归还容器。空闲时不保留节点或场景引用。
		batch.dirty.clear()
		batch.peers.clear()
		spare = batch
		if (failure) throw failure.cause
	})

	return {
		get dirty() { return current?.dirty },
		now() { return current?.stamp ?? clock.now() },
		// 同组从同一帧接续。第二次读回会覆盖首个命令已经更新的本地进度。
		refresh(peer: SceneClock | null, stamp: number) {
			if (!peer || current?.peers.has(peer)) return
			current?.peers.add(peer)
			peer.refresh(stamp)
		}
	}
}
