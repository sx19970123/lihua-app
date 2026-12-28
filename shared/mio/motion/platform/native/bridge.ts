import type { NativePath } from '../../types'
import { compileNativeTracks } from './native-tracks'
import { compileLayers } from '../shared/keyframes'
import { currentValues, transforms } from '../../core/properties'
import type { Backend } from '../../core/engine'
import type { Input, Phase } from '../../gesture/drag-plan'
import type { FollowPlan } from '../../gesture/follow'
import type { SceneFrame } from '../../scene/scene-plan'
// #ifdef APP-ANDROID
import { listenTouches } from '../../gesture/contact'
// #endif

interface Bridge {
	dispatchMotionTouch?(id: string, phase: string, x: number, y: number): boolean
	attachMotionMorph(id: string, target: UniElement, data: string): boolean
	setMotionMorph(id: string, value: number, blur: number): boolean
	retargetMotionMorph(id: string, text: string): boolean
	detachMotionMorph(id: string): void
	attachMotionGradient(id: string, target: UniElement, data: string): boolean
	setMotionGradient(id: string, progress: number): boolean
	detachMotionGradient(id: string): void
	listenMotionScenes(input: (id: string, data: string) => void): void
	attachMotionFollow(id: string, area: UniElement, data: string): boolean
	syncMotionFollow(id: string, data: string): boolean
	attachMotionPan(id: string, area: UniElement, data: string): boolean
	attachMotionScene(id: string, data: string): boolean
	updateMotionScene(id: string, data: string): boolean
	readMotionScene(id: string, presentation: boolean): string
	prepareMotionNode(id: string, element: UniElement): boolean
	playMotion(id: string, data: string, done: (error: string) => void): boolean
	stopMotion(id: string): number | null
	listenMotionDrags(input: (id: string, phase: string, value: number, speed: number) => void): void
	bindMotionDrag(id: string, area: UniElement, data: string): boolean
	setMotionDrag(id: string, value: number): void
}

// 给横向位移加透明度联动使用独立的协议值。只支持双层平移的旧基座会明确拒绝，交给通用执行层。
function followPayload(plan: FollowPlan) {
	return JSON.stringify(plan.fade ? { ...plan, axis: 'x-opacity' } : plan)
}

let sequence = 0
const prefix = 'motion.' + Date.now() + '.'

/** 先解析全部目标，再一次性启动整组。任何一步拒绝都撤销已暂存的目标。 */
export function createBridge(plugin: Bridge, path: NativePath = 'ios'): Backend {
	const platform = path === 'harmony' ? '鸿蒙' : path === 'android' ? 'Android' : 'iOS'
	const listeners = new Map<string, Input>()
	let listening = false
	const scenes = new Map<string, (data: string) => void>()
	let listeningScenes = false

	function prepare(elements: UniElement[], launch: (id: string) => boolean) {
		const id = prefix + ++sequence
		let accepted = false
		let staged = false
		try {
			for (const element of elements) {
				if (!plugin.prepareMotionNode(id, element)) return null
				staged = true
			}
			accepted = launch(id)
			return accepted ? id : null
		} finally {
			if (!accepted && (staged || scenes.has(id) || listeners.has(id))) stop(id)
		}
	}

	function stop(id: string) {
		listeners.delete(id)
		scenes.delete(id)
		return plugin.stopMotion(id)
	}

	// #ifdef APP-ANDROID
	let elementInput: boolean | undefined

	/** 5.41 的 Vapor 会绕过 View 监听器。由元素接收冒泡触点，手势识别与联动仍在原生执行。 */
	function connect(id: string, area: UniElement) {
		if (elementInput === undefined) {
			const info = uni.getAppBaseInfo()
			elementInput = Number(info.uniRuntimeVersionCode ?? info.uniRuntimeVersion) >= 5.41
		}
		if (!elementInput) return
		// 新脚本配旧基座时，UTS 代理存在但首次调用才会报缺少方法。
		const send = plugin.dispatchMotionTouch
		let bound = false
		try { bound = !!send && send(id, 'bind', 0, 0) } catch { /* 由调用方整组回退 */ }
		if (!send || !bound) throw new Error('请更新 mio-native-motion 并重编 Android 基座')
		return listenTouches(area, {
			down(_, x, y) { send(id, 'down', x, y) },
			move(x, y) { return send(id, 'move', x, y) },
			up(x, y) {
				if (x == null || y == null) send(id, 'end', 0, 0)
				else send(id, 'up', x, y)
			},
			cancel() { send(id, 'cancel', 0, 0) }
		}, 'screen').dispose
	}
	// #endif

	/** 触点监听随手势释放。输入不可用时，先撤销已挂载的会话再交给通用手势。 */
	function prepareContact(area: UniElement, elements: UniElement[], launch: (id: string) => boolean) {
		const id = prepare(elements, launch)
		if (!id) return null
		let disconnect: (() => void) | undefined
		// #ifdef APP-ANDROID
		try { if (path === 'android') disconnect = connect(id, area) }
		catch (error) { stop(id); throw error }
		// #endif
		return {
			id, path,
			dispose() {
				try { return stop(id) } finally { disconnect?.() }
			}
		}
	}

	function listenScenes() {
		if (listeningScenes) return
		plugin.listenMotionScenes((key, data) => { scenes.get(key)?.(data) })
		listeningScenes = true
	}

	return {
		path,
		attachMorph(node, plan) {
			if (typeof plugin.attachMotionMorph !== 'function' || typeof plugin.setMotionMorph !== 'function' ||
				typeof plugin.retargetMotionMorph !== 'function' || typeof plugin.detachMotionMorph !== 'function') {
				return '当前 ' + platform + ' 基座缺少文字融合模块，请重编基座'
			}
			const id = prefix + ++sequence
			if (!plugin.attachMotionMorph(id, node, JSON.stringify(plan))) return platform + ' 文字绘制层不可用，请检查基座和宿主尺寸'
			return {
				path, id,
				write(value, blur) {
					// 负值只表示本次不接管该轨道，保留另一条独立时间线的状态。
					if (!plugin.setMotionMorph(id, value ?? -1, blur ?? -1)) throw new Error(platform + ' 文字绘制层不可用')
				},
				retarget(to) {
					if (!plugin.retargetMotionMorph(id, to)) throw new Error(platform + ' 字形切换失败')
				},
				dispose() { plugin.detachMotionMorph(id) }
			}
		},
		attachGradient(node, plan, surface) {
			if (typeof plugin.attachMotionGradient !== 'function' || typeof plugin.setMotionGradient !== 'function' ||
				typeof plugin.detachMotionGradient !== 'function') return '当前 ' + platform + ' 基座没有渐变模块'
			const overlay = path === 'harmony' && plan.clip === 'text' ? surface : undefined
			if (path === 'harmony' && plan.clip === 'text' && !overlay) return '鸿蒙文字渐变需要独立的 native-view 绘制层'
			if (path === 'harmony' && plan.clip !== 'text' && node.tagName !== 'NATIVE-VIEW' &&
				(plan.clip === 'mask' || plan.from.angle !== plan.to.angle || plan.from.angle % 90 !== 0)) {
				return '鸿蒙遮罩、斜向渐变和角度动画需要以独立的 native-view 为目标'
			}
			const id = prepare(overlay ? [overlay] : [], key => plugin.attachMotionGradient(key, node, JSON.stringify(plan)))
			if (!id) return platform + ' 无法取得独立图层或字形，保留原样'
			return {
				path,
				id: path !== 'ios' || plan.slide ? id : undefined,
				write(progress) {
					if (!plugin.setMotionGradient(id, progress)) throw new Error(platform + ' 渐变图层已卸载')
				},
				dispose() { plugin.detachMotionGradient(id) }
			}
		},
		attachAxis(area, axis, slop, high, receive) {
			if (typeof plugin.attachMotionFollow !== 'function') return null
			listenScenes()
			// 独立的轴名与单一触摸区让旧版只认把手的基座明确拒绝，不占用任何绘制节点。
			// 沿用跟手计划，单位为一个逻辑像素。位移无上下限，裁切由场景表达式决定。
			const data = JSON.stringify({ axis: axis + '-delta', slop, preferHighFrameRate: high,
				revision: 0, position: 0, step: 1, length: 1, inset: 0 })
			return prepareContact(area, [area], key => {
				scenes.set(key, raw => {
					let event
					try { event = JSON.parse(raw) } catch { event = null }
					if (!event || !['hold', 'start', 'release', 'yield', 'cancel'].includes(event.phase) ||
						![event.position, event.raw, event.speed, event.age].every(Number.isFinite) || event.age < 0) {
						receive({ phase: 'unavailable' })
						return
					}
					receive({ phase: event.phase, position: event.position, delta: event.raw, speed: event.speed, age: event.age })
				})
				return plugin.attachMotionFollow(key, area, data)
			})
		},
		attachFollow(area, thumb, fill, plan, receive) {
			if (plan.fade && plan.axis !== 'x') return null
			if (typeof plugin.attachMotionFollow !== 'function' || typeof plugin.syncMotionFollow !== 'function') return null
			listenScenes()
			let revision = plan.revision
			const contact = prepareContact(area, [thumb, fill], key => {
				scenes.set(key, data => {
					let message
					try { message = JSON.parse(data) } catch { message = null }
					if (message && Number.isSafeInteger(message.revision) && message.revision !== revision) return
					if (!message || message.revision !== revision || !['hold', 'move', 'release', 'cancel', 'yield', 'tap'].includes(message.phase) ||
						![message.position, message.length, message.raw, message.speed, message.age].every(Number.isFinite) ||
						message.length <= 0 || message.age < 0 || message.position < 0 || message.position > message.length) {
						receive({ phase: 'unavailable', revision })
					} else receive(message)
				})
				return plugin.attachMotionFollow(key, area, followPayload(plan))
			})
			if (!contact) return null
			return {
				path, id: contact.id,
				sync(next) {
					revision = next.revision
					return plugin.syncMotionFollow(contact.id, followPayload(next))
				},
				dispose: contact.dispose
			}
		},
		attachPan(area, targets, plan, notify) {
			if (typeof plugin.attachMotionPan !== 'function') return platform + ' 插件未提供二维手势'
			listenScenes()
			const data = JSON.stringify(plan)
			const contact = prepareContact(area, targets, key => {
				scenes.set(key, message => {
					let frame
					try { frame = JSON.parse(message) }
					catch { frame = { turn: Number.MAX_SAFE_INTEGER, error: '原生手势通知无法解析' } }
					notify(frame)
				})
				return plugin.attachMotionPan(key, area, data)
			})
			if (!contact) return platform + ' 无法取得全部手势视图或接受计划'
			return {
				path,
				dispose() {
					try {
						const last = plugin.readMotionScene(contact.id, false)
						if (last) return JSON.parse(last).values
					} finally { contact.dispose() }
				}
			}
		},
		attachScene(targets, plan, notify) {
			if (typeof plugin.attachMotionScene !== 'function') return platform + ' 插件未提供原生联动'
			listenScenes()
			const data = JSON.stringify(plan)
			const id = prepare(targets, key => {
				scenes.set(key, data => {
					let frame: SceneFrame
					try { frame = JSON.parse(data) }
					catch { frame = { revision: -1, positions: [], events: [], error: '原生联动通知无法解析' } }
					notify(frame)
				})
				return plugin.attachMotionScene(key, data)
			})
			if (!id) return platform + ' 无法取得全部联动视图或接受计划'
			return {
				path,
				update: (revision, tracks) => plugin.updateMotionScene(id, JSON.stringify({ revision, tracks })),
				read(presentation = false) {
					const data = plugin.readMotionScene(id, presentation)
					return data ? JSON.parse(data) : null
				},
				dispose: () => stop(id)
			}
		},
		submit(plan, position, backwards, end) {
			if (plan.translateUnit === '%') return '相对位移使用通用时钟'
			const payload = path === 'ios' ? compileLayers(plan, position, backwards, path) : compileNativeTracks(plan, position, backwards, path)
			if (typeof payload === 'string') return payload
			const { elements, ...frames } = payload
			const data = JSON.stringify({ ...frames, preferHighFrameRate: plan.preferHighFrameRate })
			let ended = false
			const id = prepare(elements, key => plugin.playMotion(key, data, error => {
				ended = true
				end(error || undefined)
			}))
			if (!id) return platform + ' 无法取得全部宿主视图或启动动画'
			return () => { if (!ended) stop(id) }
		},
		bind(area, plan, input) {
			if (!listening) {
				// 回调在整个插件中只注册一次，不让 keepAlive 持有页面或已销毁的节点。
				plugin.listenMotionDrags((id, phase, value, speed) => {
					listeners.get(id)?.(phase as Phase, value, speed)
				})
				listening = true
			}
			const layers = plan.layers.map(({ target, mappings }) => {
				const values = currentValues(target)
				return { base: transforms.map(key => values[key]), mappings }
			})
			const data = JSON.stringify({ ...plan, layers })
			const contact = prepareContact(area, plan.layers.map(layer => layer.target), key => {
				listeners.set(key, input)
				return plugin.bindMotionDrag(key, area, data)
			})
			if (!contact) return platform + ' 手势区域或联动视图不可用'
			return {
				path,
				set: value => plugin.setMotionDrag(contact.id, value),
				dispose: contact.dispose
			}
		}
	}
}
