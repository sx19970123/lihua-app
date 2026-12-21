import { finite } from './expression'
import type { SceneTrack } from './scene-plan'
import type { MotionValueSnapshot, NativePath, Playback } from '../types'

export type Render = (now: number) => void

/** 一个输入只能归一组平台时钟所有。第二个观察者挂载前整组迁回通用时钟。 */
export interface SceneClock {
	readonly path: 'web' | NativePath
	readonly origin: 'web-animation' | 'native-frame'
	readonly follow?: Source
	inspect(now: number): boolean
	refresh(now: number): void
	submit(now: number): void
	fallback(reason: string): void
}

/** 单个运动值与调度、平台会话共享的播放状态。 */
export interface Driver {
	/** 本轮进入运行队列的顺序，恢复播放时排到队尾。 */
	id: number
	wakeAt: number
	fail(cause: unknown): void
	fallback(message: string): void
	pack(now: number): SceneTrack
	align(position: number, now: number): void
	route(): void
	settle(now: number): void
	handle: Playback
	at(now: number): number
	target(): number
	velocityAt(now: number): number
	snapshot(now: number): MotionValueSnapshot
	advance(now: number, dirty: Set<Render>, after: (() => void)[]): void
}

/** 维护当前值和观察者。每帧投影与上次提交值分开保存。 */
export class Source {
	peer: SceneClock | null = null
	scriptReason: string | null = null
	private readonly observers = new Set<Render>()
	private renders: Render[] | null = null
	private projected = false
	current: number
	job: Driver | null = null

	constructor(initial: number) { this.current = finite(initial) }

	get shared() { return this.observers.size > 1 }

	/** 只有增删观察者时才作废快照，回调中新挂载的场景不参与当前帧。 */
	observe(render: Render) {
		this.observers.add(render)
		this.renders = null
	}

	/** 最后一个场景退出时清除其平台回退原因。 */
	unobserve(render: Render) {
		this.observers.delete(render)
		this.renders = null
		if (!this.observers.size) this.scriptReason = null
	}

	at(now: number) { return this.job ? this.job.at(now) : this.current }

	// 同值仍可打断在途任务、覆盖两帧间的投影，或与原生跟手位置重新同步。
	unchanged(next: number) {
		return !this.job && !this.projected && this.peer?.follow !== this && next === this.current
	}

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
			this.projected = false
			this.current = finite(next)
			if (dirty) dirty.add(this.peer.submit)
			else this.peer.submit(now)
			return
		}
		if (!this.projected && this.current === next) return
		this.projected = false
		this.current = finite(next)
		if (dirty) {
			for (const render of this.observers) dirty.add(render)
		} else {
			const current = this.renders ??= Array.from(this.observers)
			for (const render of current) render(now)
		}
	}
}
