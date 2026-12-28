import { isNativePath } from '../types'
import type { Clock } from '../core/clock'
import { frameRateHint } from '../core/frame-rate'
import { evaluateLayers, layerFallback, planLayers, rememberNativeColors, sceneLayers } from './scene-layers'
import { followInput, type SceneEvent } from './scene-plan'
import { expressions, mixColor, when } from './expression'
import { declarePan, mountPan, type PanDriver } from '../gesture/pan'
import { claim, cleanup, release } from '../core/ownership'
import { channel, clamp, isScroll, properties, write, type Property } from '../core/properties'
import type { Backend } from '../core/engine'
import { sceneSession } from './scene-session'
import { writeScroll } from '../platform/shared/scroll'
import type { Motion, MotionPresentation, MotionScene, MotionSceneBuilder, MotionValueSnapshot, Playback } from '../types'
import { valueScope } from './value'

type Listener = {
	id: number
	last: SceneEvent
	pending: boolean
} & ({ event: 'enter' | 'leave', notify: () => void } | { event: 'step', notify: (step: number) => void })

const sharedReason = '跨场景共享运动值使用通用时钟'

function updateEvent(listener: Listener, next: SceneEvent) {
	listener.pending = next !== listener.last && (listener.event === 'step' || next === (listener.event === 'enter'))
	listener.last = next
}

/** 一个实例复用输入时钟，各场景自行管理事件、写入权和平台会话。 */
export function sceneScope(clock: Clock, forced: boolean, fx: Motion, disposing: () => boolean, backend?: Backend) {
	const values = valueScope(fx, clock, forced, disposing)
	const active = new Set<MotionScene>()

	const scene: Motion['scene'] = (declare, options = {}) => {
		const highRate = frameRateHint(options.frameRate) ?? options.preferHighFrameRate
		const program = expressions()
		const layers = sceneLayers(program, check)
		const listeners: Listener[] = []
		let pan: ReturnType<typeof declarePan> | undefined
		let driver: PanDriver | undefined
		const actions: { target: UniElement, channels: Set<string>, job?: Playback }[] = []
		let sealed = false
		let reason: string | null = values.reason
		let revision = 0

		function check() {
			if (sealed) throw new Error('联动声明已结束')
		}

		const on: MotionSceneBuilder['on'] = (condition, event, notify) => {
			check()
			if ((event !== 'enter' && event !== 'leave') || typeof notify !== 'function') {
				throw new TypeError('需要 enter 或 leave 事件及回调')
			}
			listeners.push({ id: program.condition(condition), event, last: false, pending: false, notify })
		}

		declare({
			bind: layers.bind, mixColor, when, on,
			onStep(value, notify) {
				check()
				if (typeof notify !== 'function') throw new TypeError('需要跨档回调')
				listeners.push({ id: program.step(value), event: 'step', last: 0, pending: false, notify })
			},
			pan(area, config) {
				check()
				if (pan) throw new RangeError('每组联动只能声明一个手势区域')
				pan = declarePan(area, config?.onView, program, check)
				return pan.pan
			},
			onEnter(condition, { target, keyframes, duration, ease }) {
				check()
				if (!target || target.isConnected === false || !target.style?.setProperty) throw new TypeError('无效的动作节点')
				const frames = keyframes.map(frame => ({ ...frame }))
				const keys = frames.flatMap(frame => Object.keys(properties(frame)) as Property[])
				const channels = new Set<string>(keys.map(channel))
				const action: typeof actions[number] = { target, channels }
				const animation = fx.timeline({ onError: fail }).keyframes(target, frames, { duration, ease })
				actions.push(action)
				on(condition, 'enter', () => {
					action.job?.cancel()
					if (handle.active) action.job = animation.play()
				})
			}
		})
		sealed = true
		program.seal()
		const { nodes, paints, claims } = layers.seal(actions)
		if (!claims.length && !listeners.length) throw new RangeError('联动场景需要绑定或事件')
		const sources = program.inputs.map(values.resolve)
		const follow = followInput(program.inputs)
		if (pan) claims.push({ target: pan.area, keys: ['drag'] })
		const owner = { cancel: dispose }
		let native: ReturnType<typeof sceneSession> | undefined

		function dispose() {
			if (!active.delete(handle)) return
			revision++
			for (const action of actions) action.job?.cancel()
			actions.length = 0
			pan = undefined
			if (driver) {
				try {
					const last = driver.dispose()
					if (Array.isArray(last) && last.length === 5 && last.every(Number.isFinite)) {
						for (let i = 0; i < last.length; i++) program.values[sources.length + i] = last[i]
						evaluate(clock.now())
						commit('handoff')
					}
				} catch { /* 节点可能已卸载 */ }
				driver = undefined
			}
			if (native?.active) {
				// 交给普通时间线前冻结到最后提交的位置，避免从挂载时的样式重新起跑。
				const stamp = clock.now()
				native.read(stamp)
				native.detach()
				try {
					evaluate(stamp)
					commit('handoff')
				} catch { /* 节点可能已卸载 */ }
			}
			for (const source of sources) source.unobserve(render)
			release(owner, claims)
			nodes.length = paints.length = claims.length = listeners.length = 0
		}

		// 所有节点和条件都算完以后才能提交样式。声明无效时不能夺走已有任务的写入权。
		function evaluate(now: number) {
			program.begin()
			for (let i = 0; i < sources.length; i++) program.values[i] = sources[i].forScene(now)
			evaluateLayers(program, nodes, paints)
			for (const listener of listeners) {
				const value = program.read(listener.id)
				updateEvent(listener, listener.event === 'step' ? value : !!value)
			}
		}

		function fail(message: string) {
			reason = message
			dispose()
			options.onError?.(message)
		}

		// 到站或读回时只校准滚动指令，不触发事件、不写节点。否则脚本接管时会把终点当成新目标。
		function rememberScroll() {
			program.begin()
			for (let i = 0; i < sources.length; i++) program.values[i] = sources[i].current
			for (const { scroll, frame, bindings } of nodes) {
				if (!scroll) continue
				for (const { key, id } of bindings) if (isScroll(key)) frame[key] = clamp(key, program.read(id))
			}
		}

		function notify(turn: number) {
			for (const listener of listeners) {
				if (turn !== revision) return
				if (!listener.pending) continue
				if (listener.event === 'step') listener.notify(listener.last as number)
				else listener.notify()
			}
		}

		function validEvents(events: SceneEvent[]) {
			return Array.isArray(events) && events.length === listeners.length && listeners.every((listener, i) =>
				listener.event === 'step' ? Number.isInteger(events[i]) : typeof events[i] === 'boolean')
		}

		function crossed(events: SceneEvent[]) {
			for (let i = 0; i < events.length; i++) updateEvent(listeners[i], events[i])
			try { notify(++revision) } catch (error) { fail(String(error)) }
		}

		function fallback(message: string) {
			for (const source of sources) {
				if (!handle.active) return
				source.scriptReason = message
				source.job?.fallback(message)
			}
		}

		function rejected(message: string) {
			// 原生坐标只有手势执行层能连续提供，失去来源后由控件接回读数。
			if (follow) return fail(message)
			reason = message
			render(clock.now(), 'handoff')
			fallback(message)
		}

		// 场景交接与普通采样共用写入顺序，同一文字层的进度与虚化一起提交。
		function commit(mode: 'initial' | 'frame' | 'handoff' | 'retry') {
			const force = mode !== 'frame'
			const turn = revision
			for (const { target, frame, bindings, scroll } of nodes) {
				if (turn !== revision) return
				const styles = scroll?.styles ?? bindings
				if (styles.length) write(target, frame, force, styles)
				// 交接时只冻结样式。若平台拒绝新指令，仍应补交本次改变的滚动轴。
				if (scroll && mode !== 'handoff' && turn === revision) {
					writeScroll(target, frame, mode === 'initial' ? undefined : scroll)
				}
			}
			for (const { effect, frame } of paints) {
				if (turn !== revision) return
				write(effect, frame, force)
			}
		}

		function render(now: number, mode: 'initial' | 'frame' | 'handoff' = 'frame') {
			if (!handle.active) return
			const initial = mode === 'initial'
			const turn = ++revision
			try {
				if (!initial) evaluate(now)
				const rejected = native?.update(now)
				if (rejected && follow) return fail(rejected)
				if (rejected) reason = rejected
				if (!native?.active) commit(rejected ? 'retry' : mode)
				if (!initial && listeners.length) notify(turn)
				// 另一输入的命令可能比终点通知先到。新批次中静止的轨道不会再收到显示帧。
				if (native?.active) native.settle(now)
				if (rejected) fallback(rejected)
			} catch (error) {
				if (initial) throw error
				fail(String(error))
			}
		}

		/** 脚本联动不构造桥接计划。保留平台不可用、共享输入与布局降级的原因顺序。 */
		function mount(now: number) {
			const attach = backend?.attachScene
			if (!pan && !attach && !paints.length) return
			const unsupported = layerFallback(nodes, paints, isNativePath(backend?.path))
			if (!pan) {
				if (paints.length && unsupported) reason = unsupported
				else if (!attach) return
				else reason = sources.some(source => source.shared) ? sharedReason : unsupported
				if (reason) return
			}
			const { targets, plan } = planLayers(program, nodes, paints, listeners.map(listener => listener.id))
			if (highRate != null) plan.preferHighFrameRate = highRate
			if (options.measureFrameIntervals && !pan) plan.measureFrameIntervals = true
			// 旧基座须明确拒绝跟手输入，不能把持续变化的手势位置当作静止值。
			if (follow) {
				plan.version = 2
				plan.follow = follow
			}
			if (pan) {
				const host = { clock, active: () => handle.active, render, validEvents, crossed, fail }
				driver = mountPan(pan, host, targets, plan, forced, !unsupported && !sources.length, backend?.attachPan)
				reason = driver.reason ?? null
				return
			}
			if (!attach) return
			// 纯脚本和独立手势不需要额外的平台时钟、轨道记录或通知回调。
			const aligned = !follow && nodes.some(n => n.scroll) ? rememberScroll : undefined
			native = sceneSession(clock, sources, validEvents, render, crossed, rejected, fail, follow?.index, aligned)
			try {
				const next = attach(targets, plan, native.receive, clock)
				if (typeof next === 'string') reason = next
				else reason = native.connect(next, now)
			} catch (error) { reason = String(error) }
		}

		const handle: MotionScene = {
			get active() { return active.has(handle) },
			get path() { return driver?.path ?? native?.path ?? 'script' },
			get frameStats() { return native?.frameStats ?? null },
			get reason() { return driver?.reason ?? reason },
			async snapshot() {
				const stamp = clock.now()
				const origin = native?.read(stamp) ? native.origin : null
				return new Map(program.inputs.map((input, i) => {
					const frame: MotionValueSnapshot = sources[i].inspect(stamp)
					return [input, origin ? { ...frame, source: origin } : frame] as const
				}))
			},
			async presentation() {
				const result = new Map<UniElement, MotionPresentation>()
				const layers = native?.read(clock.now(), true)?.presentation
				if (Array.isArray(layers)) nodes.forEach(({ target }, i) => {
					const frame = layers[i]
					if (frame && Number.isFinite(frame.opacity) && Array.isArray(frame.transform) &&
						frame.transform.length === 6 && frame.transform.every(Number.isFinite)) result.set(target, frame)
				})
				return result
			},
			dispose
		}

		if (disposing()) return handle
		const now = clock.now()
		evaluate(now)
		active.add(handle)
		// 微信二次转译会把 try 块内的局部变量提升到声明函数，避免压缩后遮蔽模块引用。
		let interrupted: boolean, shared: boolean, stamp: number
		try {
			interrupted = claim(owner, claims)
			if (!handle.active) return handle
			// 旧任务的取消回调可能更新输入。
			shared = sources.some(source => source.peer)
			sources.forEach(source => {
				source.peer?.refresh(now)
				source.peer?.fallback(sharedReason)
			})
			stamp = interrupted || shared ? clock.now() : now
			if (interrupted || shared) evaluate(stamp)
			sources.forEach(source => source.observe(render))
			mount(stamp)
			if (isNativePath(handle.path)) rememberNativeColors(nodes)
			if (native?.active) {
				native.start(stamp)
			} else if (!isNativePath(driver?.path)) {
				render(stamp, 'initial')
				if (reason) fallback(reason)
			}
		} catch (error) {
			dispose()
			throw error
		}
		return handle
	}

	return {
		scene,
		value: values.value,
		dispose() {
			cleanup([...Array.from(active, handle => handle.dispose), values.dispose])
		}
	}
}
