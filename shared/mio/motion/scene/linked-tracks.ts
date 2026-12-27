import type { Clock } from '../core/clock'
import { frameRateHint } from '../core/frame-rate'
import { expressions } from './expression'
import { claim, release } from '../core/ownership'
import { describeTrack, stationary, type AttachScene, type SceneFrame, type SceneSession } from './scene-plan'
import { sample, type Track } from '../core/timeline'
import type { Motion, MotionExpression, MotionFrameRate, MotionOperand } from '../types'

type Axis = 'x' | 'y' | 'rotate' | 'scaleX' | 'scaleY'
type Layer = { target: UniElement, bindings: Partial<Record<Axis, MotionOperand>> }

/** 组件私有的临时变换层。宿主在提交最终布局时一并移除变换。 */
export interface TrackLayers<T> {
	/** 建立原生联动时读取一次，重定向复用原会话。 */
	readonly frameRate?: MotionFrameRate
	accept(target: T): boolean
	bind(values: { [K in keyof T]: MotionExpression }): Layer[] | null
}

export const trackScopes = new WeakMap<Motion, { attach: AttachScene, clock: Clock, stops: Set<() => void> }>()

/** 一组连续动作使用同一绝对轨道时间，改目标时只读一次最近提交的位置。 */
export function linkedTracks<T extends Record<string, number>>(fx: Motion, initial: T,
	layout: TrackLayers<T>, stop: () => void) {
	const scope = trackScopes.get(fx)
	if (!scope) return null
	const { attach, clock, stops } = scope
	const program = expressions()
	const inputs = {} as { [K in keyof T]: MotionExpression }
	const keys = Object.keys(initial) as (keyof T)[]
	for (const key of keys) {
		inputs[key] = fx.value(initial[key])
		program.number(inputs[key])
	}
	const nodes = layout.bind(inputs)
	if (!nodes?.length || nodes.some(n => !n.target?.style?.setProperty || n.target.isConnected === false)) return null
	const layers = nodes.map(({ bindings }) => ({
		base: [0, 0, 0, 1, 1],
		bindings: (Object.keys(bindings) as Axis[]).map(key => ({ key, id: program.number(bindings[key]!) }))
	}))
	const claims = nodes.map(({ target }) => ({ target, keys: ['transform'] }))
	const owner = { cancel: stop }
	let revision = 0, active = -1, end = 0, start = 0, started = 0
	let complete: ((time: number) => void) | undefined
	let lost = false
	let session: SceneSession | null = null

	function dispose() {
		if (!session) return
		const prior = session
		session = null
		stops.delete(stop)
		release(owner, claims)
		// 冻结最后显示的组合，避免原生层先复位而模板内的内容还差一帧。
		try { prior.dispose() } catch { /* 宿主可能已经释放 */ }
	}

	function position(frame: SceneFrame | null) {
		if (frame?.revision !== revision || frame.positions?.length !== keys.length) return null
		const time = frame.positions?.[active]
		return Number.isFinite(time) && time >= start && time <= end ? time : null
	}

	function estimate() {
		return Math.min(end, start + Math.max(0, clock.now() - started))
	}

	function receive(frame: SceneFrame) {
		if (!session || (frame && frame.revision >= 0 && frame.revision !== revision)) return
		const last = position(frame)
		const done = complete
		dispose()
		// 无条件的轨道组只在终点通知。中途失败从最后可用时间恢复脚本绘制。
		done?.(last ?? estimate())
	}

	const next = attach(nodes.map(node => node.target), {
		version: 1, inputs: keys.map(key => initial[key]), code: program.code, layers, events: [],
		preferHighFrameRate: frameRateHint(layout.frameRate)
	}, receive, clock)
	if (typeof next === 'string') return null
	session = next
	stops.add(stop)
	claim(owner, claims)
	return {
		dispose,
		time() {
			try {
				const last = session ? position(session.read()) : null
				if (last !== null) return last
			} catch { /* 读数丢失时按时钟估算本次交接点 */ }
			lost = true
			return estimate()
		},
		play(target: T, tracks: Map<keyof T, Track>, time: number, until: number, done: (time: number) => void) {
			if (!session || lost || !layout.accept(target)) return false
			active = keys.findIndex(key => tracks.has(key))
			if (active < 0) return false
			end = until
			start = time
			started = clock.now()
			complete = done
			const commands = keys.map(key => {
				const track = tracks.get(key)
				return track ? describeTrack(track, sample(track, time), time, until, 1) : stationary(target[key])
			})
			return session.update(++revision, commands)
		}
	}
}
