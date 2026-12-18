import { isNativePath } from '../types'
import type { Clock } from '../core/clock'
import { frameRateHint } from '../core/frame-rate'
import { gradientBinding } from '../effects/gradient'
import { morphBinding } from '../effects/morph'
import { followInput, type SceneEvent, type ScenePlan } from './scene-plan'
import { expressions, when } from './expression'
import { declarePan, mountPan, type PanDriver } from '../gesture/pan'
import { claim, cleanup, release, type Claim } from '../core/ownership'
import { channel, clamp, currentValues, isEffect, properties, transforms, write, type Property, type Values } from '../core/properties'
import type { Backend } from '../core/engine'
import { sceneSession } from './scene-session'
import type { Motion, MotionBindings, MotionGradient, MotionMorph, MotionOperand, MotionPresentation, MotionScene, MotionSceneBuilder, MotionValueSnapshot, Playback } from '../types'
import { valueScope } from './value'

interface Layer {
	target: UniElement
	bindings: { key: Property, id: number }[]
	frame: Values
}

type Listener = {
	id: number
	last: SceneEvent
	pending: boolean
} & ({ enter: boolean, notify: () => void } | { enter: null, notify: (step: number) => void })

function updateEvent(listener: Listener, next: SceneEvent) {
	listener.pending = next !== listener.last && (listener.enter === null || next === listener.enter)
	listener.last = next
}

const supported: Property[] = [...transforms, 'opacity', 'width', 'height', 'borderRadius']

export function sceneScope(clock: Clock, forced: boolean, fx: Motion, disposing: () => boolean, backend?: Backend) {
	const values = valueScope(clock, forced, disposing)
	const active = new Set<MotionScene>()

	const scene: Motion['scene'] = (declare, options = {}) => {
		const highRate = frameRateHint(options.frameRate) ?? options.preferHighFrameRate
		const program = expressions()
		const layers = new Map<UniElement, Layer>()
		const paints = new Map<MotionGradient | MotionMorph, Layer & { morph?: string }>()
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

		function bindElement(target: UniElement, bindings: MotionBindings) {
			if (!target || typeof target.style?.setProperty !== 'function' || target.isConnected === false) {
				throw new TypeError('联动目标须为已挂载的可写节点')
			}
			const layer: Layer = layers.get(target) ?? { target, bindings: [], frame: {} }
			const names = Object.keys(bindings) as (keyof MotionBindings)[]
			if (!names.length) throw new RangeError('请指定联动属性')
			for (const name of names) {
				const id = program.number(bindings[name]!)
				const keys: Property[] = name === 'scale' ? ['scaleX', 'scaleY'] : [name]
				for (const key of keys) {
					if (!supported.includes(key)) throw new TypeError('不支持的联动属性 ' + key)
					if (layer.bindings.some(b => b.key === key)) throw new RangeError('重复的联动属性 ' + key)
					layer.bindings.push({ key, id })
				}
			}
			layers.set(target, layer)
		}

		// 微信会将压缩后的循环变量提升到函数作用域。把节点遍历与模块调用分开，只在声明时解析绘制层。
		function bind(target: UniElement | MotionGradient | MotionMorph, spec: MotionBindings | { value?: MotionOperand, blur?: MotionOperand }) {
			check()
			if (!target || !isEffect(target)) return bindElement(target, spec as MotionBindings)
			const morph = morphBinding(target)
			const paint = morph ?? gradientBinding(target)
			const keys = Object.keys(spec) as ('value' | 'blur')[]
			if (!paint || !keys.length || keys.some(key => key !== 'value' && (!morph || key !== 'blur'))) {
				throw new TypeError('联动需要已挂载的绘制层及 value 属性，文字层还支持 blur')
			}
			const layer: Layer & { morph?: string } = paints.get(target) ?? { target: paint.node, bindings: [], frame: {}, morph: morph?.driver.id }
			for (const key of keys) {
				if (layer.bindings.some(b => b.key === key)) throw new RangeError('重复的联动属性 ' + key)
				layer.bindings.push({ key, id: program.number((spec as { value?: MotionOperand, blur?: MotionOperand })[key]!) })
			}
			paints.set(target, layer)
		}

		const on: MotionSceneBuilder['on'] = (condition, event, notify) => {
			check()
			if ((event !== 'enter' && event !== 'leave') || typeof notify !== 'function') {
				throw new TypeError('需要 enter 或 leave 事件及回调')
			}
			listeners.push({ id: program.condition(condition), enter: event === 'enter', last: false, pending: false, notify })
		}

		declare({
			bind, when, on,
			onStep(value, notify) {
				check()
				if (typeof notify !== 'function') throw new TypeError('需要跨档回调')
				listeners.push({ id: program.step(value), enter: null, last: 0, pending: false, notify })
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
		if (actions.some(action => layers.get(action.target)?.bindings.some(b => action.channels.has(channel(b.key))))) {
			throw new RangeError('一次性动作不能覆盖同组的连续绑定')
		}
		if (!layers.size && !paints.size && !listeners.length) throw new RangeError('联动场景需要绑定或事件')
		const sources = program.inputs.map(values.resolve)
		const follow = followInput(program.inputs)
		const nodes = Array.from(layers.values())
		const claims: Claim[] = nodes.map(({ target, bindings }) => ({ target, keys: new Set(bindings.map(b => channel(b.key))) }))
		paints.forEach(({ bindings }, target) => claims.push({ target, keys: bindings.map(b => b.key) }))
		if (pan) claims.push({ target: pan.area, keys: ['drag'] })
		const owner = { cancel: dispose }
		const native = sceneSession(clock, sources, validEvents, render, crossed, rejected, fail, follow?.index)

		function dispose() {
			if (!active.delete(handle)) return
			revision++
			for (const action of actions) action.job?.cancel()
			if (driver) {
				try {
					const last = driver.dispose()
					if (last?.length === 5 && last.every(Number.isFinite)) {
						for (let i = 0; i < last.length; i++) program.values[sources.length + i] = last[i]
						evaluate(clock.now())
						commit(true)
					}
				} catch { /* 节点可能已卸载 */ }
				driver = undefined
			}
			if (native.active) {
				// 交给普通时间线前冻结到最后提交的位置，避免从挂载时的样式重新起跑。
				const stamp = clock.now()
				native.read(stamp)
				native.detach()
				try {
					evaluate(stamp)
					commit(true)
				} catch { /* 节点可能已卸载 */ }
			}
			for (const source of sources) {
				source.observers.delete(render)
				if (!source.observers.size) source.scriptReason = null
			}
			release(owner, claims)
			layers.clear()
			paints.clear()
			nodes.length = claims.length = listeners.length = 0
		}

		// 所有节点和条件都算完以后才能提交样式。声明无效时不能夺走已有任务的写入权。
		function evaluate(now: number) {
			program.begin()
			for (let i = 0; i < sources.length; i++) program.values[i] = sources[i].forScene(now)
			for (const { target, bindings, frame } of nodes) {
				if (target.isConnected === false) throw new Error('联动目标节点已卸载')
				for (const { key, id } of bindings) frame[key] = clamp(key, program.read(id))
			}
			for (const [target, layer] of paints) {
				if (!target.active || layer.target.isConnected === false) throw new Error('绘制层已卸载')
				for (const { key, id } of layer.bindings) layer.frame[key] = clamp(key, program.read(id))
			}
			for (const listener of listeners) {
				const value = program.read(listener.id)
				updateEvent(listener, listener.enter === null ? value : !!value)
			}
		}

		function fail(message: string) {
			reason = message
			dispose()
			options.onError?.(message)
		}

		function notify(turn: number) {
			for (const listener of listeners) {
				if (turn !== revision) return
				if (!listener.pending) continue
				if (listener.enter === null) listener.notify(listener.last as number)
				else listener.notify()
			}
		}

		function validEvents(events: SceneEvent[]) {
			return Array.isArray(events) && events.length === listeners.length && listeners.every((listener, i) =>
				listener.enter === null ? Number.isInteger(events[i]) : typeof events[i] === 'boolean')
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
			render(clock.now(), false, true)
			fallback(message)
		}

		// 场景交接与普通采样共用写入顺序，同一文字层的进度与虚化一起提交。
		function commit(force: boolean) {
			const turn = revision
			for (const { target, frame } of nodes) {
				if (turn !== revision) return
				write(target, frame, force)
			}
			for (const [target, { frame }] of paints) {
				if (turn !== revision) return
				write(target, frame, force)
			}
		}

		function render(now: number, initial = false, force = false) {
			if (!handle.active) return
			const turn = ++revision
			try {
				if (!initial) evaluate(now)
				const rejected = native.active ? native.update(now) : null
				if (rejected && follow) return fail(rejected)
				if (rejected) reason = rejected
				if (!native.active) commit(initial || force || !!rejected)
				if (!initial) notify(turn)
				// 另一输入的命令可能比终点通知先到。新批次中静止的轨道不会再收到显示帧。
				if (native.active) native.settle(now)
				if (rejected) fallback(rejected)
			} catch (error) {
				if (initial) throw error
				fail(String(error))
			}
		}

		function mount(now: number) {
			const layout = nodes.some(layer => layer.bindings.some(b => !transforms.includes(b.key) && b.key !== 'opacity'))
			const targets = nodes.map(n => n.target)
			const plan: ScenePlan = {
				version: 1, inputs: program.values.slice(), code: program.code,
				events: listeners.map(listener => listener.id),
				layers: nodes.map(({ target, bindings }) => {
					const state = currentValues(target)
					return { base: transforms.map(key => state[key]!), bindings: bindings.slice() }
				})
			}
			if (highRate != null) plan.preferHighFrameRate = highRate
			if (options.measureFrameIntervals && !pan) plan.measureFrameIntervals = true
			// 旧基座须明确拒绝跟手输入，不能把持续变化的手势位置当作静止值。
			if (follow) {
				plan.version = 2
				plan.follow = follow
			}
			// 已注册文字层按宿主合并，避免与同节点的位移、透明度重复注册视图。
			let compatible = !layout
			for (const layer of paints.values()) {
				if (!isNativePath(backend?.path) || !layer.morph) {
					compatible = false
					break
				}
				let index = targets.indexOf(layer.target)
				if (index < 0) {
					index = targets.push(layer.target) - 1
					plan.layers.push({ base: [0, 0, 0, 1, 1], bindings: [] })
				}
				plan.layers[index].morph = layer.morph
				plan.layers[index].bindings.push(...layer.bindings)
			}
			if (pan) {
				const host = { clock, active: () => handle.active, render, validEvents, crossed, fail }
				driver = mountPan(pan, host, targets, plan, forced, compatible && !sources.length, backend?.attachPan)
				reason = driver.reason ?? null
				return
			}
			if (paints.size && !compatible) {
				reason = Array.from(paints.keys()).some(t => t.kind === 'motion-morph') ? '文字绘制联动使用通用时钟' : '渐变联动使用通用时钟'
				return
			}
			const attach = backend?.attachScene
			if (!attach) return
			if (sources.some(source => source.observers.size > 1)) {
				reason = '跨场景共享运动值使用通用时钟'
				return
			}
			if (layout) {
				reason = '布局或圆角联动使用通用时钟'
				return
			}
			try {
				const next = attach(targets, plan, native.receive, clock)
				if (typeof next === 'string') reason = next
				else reason = native.connect(next, now)
			} catch (error) { reason = String(error) }
		}

		const handle: MotionScene = {
			get active() { return active.has(handle) },
			get path() { return driver?.path ?? native.path },
			get frameStats() { return native.frameStats },
			get reason() { return driver?.reason ?? reason },
			async snapshot() {
				const stamp = clock.now()
				const read = native.read(stamp)
				return new Map(program.inputs.map((input, i) => {
					const frame: MotionValueSnapshot = sources[i].inspect(stamp)
					return [input, read ? { ...frame, source: native.origin } : frame] as const
				}))
			},
			async presentation() {
				const result = new Map<UniElement, MotionPresentation>()
				const layers = native.read(clock.now(), true)?.presentation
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
				source.peer?.fallback('跨场景共享运动值使用通用时钟')
			})
			stamp = interrupted || shared ? clock.now() : now
			if (interrupted || shared) evaluate(stamp)
			sources.forEach(source => source.observers.add(render))
			mount(stamp)
			if (native.active) {
				// 读数在按压展开后才挂载，最近一次跨档位置与此刻触点可能分处阈值两侧。
				if (follow) {
					const first = native.read(stamp)
					if (!first) throw new Error('无法读取跟手起点')
					crossed(first.events)
				}
				// 挂载恰好发生在最后两次脚本帧之间时，已到站的轨道不会再有平台回调。
				native.settle(stamp)
			} else if (!isNativePath(driver?.path)) {
				render(stamp, true)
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
