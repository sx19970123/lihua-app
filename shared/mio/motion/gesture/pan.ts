import type { Clock } from '../core/clock'
import { curveFor, linear } from '../core/easing'
import { finite, type expressions } from '../scene/expression'
import type { SceneEvent, ScenePlan } from '../scene/scene-plan'
import { milliseconds } from '../core/timeline'
import { listenTouches, type TouchInput } from './contact'
import type { ExecutionPath, MotionPan, MotionPanEvent, MotionPanTarget } from '../types'
// #ifdef WEB
import { attachPointer } from '../platform/web/pointer'
// #endif
// #ifdef MP-WEIXIN
import { attachWeixinPan } from '../platform/weixin/weixin-pan'
// #endif

type Program = ReturnType<typeof expressions>
type Action = ReturnType<typeof action>
type Event = 'release' | 'settled'
export interface PanPlan {
	scene: ScenePlan
	rules: { test: number | null, x?: number, y?: number, duration: number, curve: number[], lock: boolean }[]
}

export interface PanFrame {
	turn: number
	phase: 'cross' | 'release' | 'settled' | 'cancel'
	values: number[]
	events: SceneEvent[]
	index?: number
	error?: string
}

export interface PanDriver {
	readonly path: ExecutionPath
	readonly reason?: string | null
	dispose(): number[] | void
}

export type AttachPan = (area: UniElement, targets: UniElement[], plan: PanPlan,
	notify: (frame: PanFrame) => void) => PanDriver | string

function action(target: MotionPanTarget, test: number | null) {
	if (!target || typeof target.key !== 'string' || !target.key.trim()) throw new TypeError('请指定松手结果的标识')
	const { x, y } = target.to
	if (x === undefined && y === undefined) throw new RangeError('请指定松手的目标位置')
	if (x !== undefined) finite(x)
	if (y !== undefined) finite(y)
	if (target.ease && target.spring) throw new TypeError('松手缓动与弹簧只能指定一种')
	const duration = milliseconds(target.duration ?? (target.spring ? 420 : 260))
	const ease = curveFor(target.spring ?? target.ease, duration)
	const curve = ease === linear ? [0] : ease.bezier ? [1, ...ease.bezier] : ease.parameters!
	return { key: target.key, ease, rule: { test, x, y, duration, curve, lock: !!target.lock } }
}

const restore = action({ key: 'restore', to: { x: 0, y: 0 }, duration: 220 }, null)

export function declarePan(area: UniElement, onView: ((command: string) => void) | undefined,
	program: Program, check: () => void) {
	if (!area || area.isConnected === false) throw new TypeError('手势需要已挂载的触摸区域')
	const x = program.signal(), y = program.signal()
	const velocityX = program.signal(), velocityY = program.signal(), pressed = program.signal()
	const callbacks: Record<Event, ((event: MotionPanEvent) => void)[]> = { release: [], settled: [] }
	let rules: Action[] | null = null
	const pan: MotionPan = {
		x, y, velocityX, velocityY, distance: x.hypot(y), dragging: pressed.eq(1),
		release({ cases, fallback }) {
			check()
			if (rules) throw new RangeError('重复的松手规则')
			rules = [...cases.map(item => action(item, program.condition(item.when))), action(fallback, null)]
		},
		on(event, listener) {
			check()
			if ((event !== 'release' && event !== 'settled') || typeof listener !== 'function') {
				throw new TypeError('需要 release 或 settled 事件及回调')
			}
			callbacks[event].push(listener)
		}
	}
	return { area, onView, program, pan, callbacks, get actions() { return rules ?? [restore] } }
}

type Declaration = ReturnType<typeof declarePan>
interface Host {
	clock: Clock
	active(): boolean
	render(now: number): void
	validEvents(events: SceneEvent[]): boolean
	crossed(events: SceneEvent[]): void
	fail(reason: string): void
}

export function mountPan(declaration: Declaration, host: Host, targets: UniElement[], scene: ScenePlan,
	forced: boolean, compatible: boolean, attach?: AttachPan): PanDriver {
	const { area, onView, program, actions, callbacks } = declaration
	const { clock, active, fail } = host
	const base = program.inputs.length
	const values = program.values
	const plan = { scene, rules: actions.map(a => a.rule) }
	let turn = 0, released = -1, settled = -1
	let reason = forced ? '已指定兼容实现' : compatible ? '当前构建使用通用手势' : '混合输入或布局联动使用通用手势'
	let tracking = false, dragging = false, locked = false
	let x0 = 0, y0 = 0, px = 0, py = 0, time = 0
	let stop: (() => void) | null = null

	function notify(event: Event, index: number, sample: number[]) {
		const key = actions[index].key
		const current = turn
		const [x, y, velocityX, velocityY] = sample
		for (const fn of callbacks[event]) {
			if (!active() || current !== turn) break
			fn({ key, x, y, velocityX, velocityY })
		}
	}

	// 原生层只传越界和交接帧。轮次与阶段共同过滤重抓前的迟到消息。
	function receive(frame: PanFrame) {
		if (!active() || frame?.turn < turn) return
		if (frame?.error) return fail(frame.error)
		if (!frame || !Number.isSafeInteger(frame.turn) || !Array.isArray(frame.values) || frame.values.length !== 5 ||
			!frame.values.every(Number.isFinite) || !host.validEvents(frame.events)) return fail('无效的手势联动通知')
		const { phase, index } = frame
		if (phase !== 'cross' && phase !== 'release' && phase !== 'settled' && phase !== 'cancel') {
			return fail('无效的手势阶段')
		}
		if (settled === frame.turn || (phase === 'release' && released === frame.turn)) return
		if (phase === 'settled' && released !== frame.turn) return
		turn = frame.turn
		if (phase === 'cancel' || phase === 'settled') settled = turn
		if (phase === 'release') released = turn
		for (let i = 0; i < 5; i++) values[base + i] = frame.values[i]
		host.crossed(frame.events)
		if (!active() || turn !== frame.turn || phase === 'cross' || phase === 'cancel') return
		if (index == null || !Number.isInteger(index) || !actions[index]) return fail('无效的松手分支')
		try { notify(phase, index, frame.values) } catch (error) { fail(String(error)) }
	}

	if (!forced && compatible && attach) {
		try {
			const next = attach(area, targets, plan, receive)
			if (typeof next !== 'string') return next
			reason = next
		} catch (error) { reason = String(error) }
	}

	function paint(x: number, y: number, vx: number, vy: number, held: boolean, now: number) {
		values[base] = x
		values[base + 1] = y
		values[base + 2] = vx
		values[base + 3] = vy
		values[base + 4] = held ? 1 : 0
		host.render(now)
	}

	function interrupt() {
		turn++
		stop?.()
		stop = null
		tracking = dragging = false
	}

	function release(cancelled: boolean) {
		if (!tracking) return
		tracking = false
		if (!dragging) return
		dragging = false
		const now = clock.now(), current = turn
		try {
			if (now - time > 80) paint(values[base], values[base + 1], 0, 0, true, now)
			if (!active() || turn !== current) return
			const index = cancelled ? -1 : actions.findIndex(({ rule }) => rule.test == null || !!program.read(rule.test))
			const { rule, ease } = cancelled ? restore : actions[index]
			const sample = values.slice(base)
			const [fromX, fromY] = sample
			const dx = (rule.x ?? fromX) - fromX, dy = (rule.y ?? fromY) - fromY
			const duration = dx || dy ? rule.duration : 0
			locked = rule.lock
			paint(fromX, fromY, 0, 0, false, now)
			if (!active() || current !== turn) return
			function tick(stamp: number) {
				if (!active() || current !== turn) return
				try {
					const t = duration ? Math.min(1, Math.max(0, (stamp - now) / duration)) : 1
					const p = ease.at(t)
					const rate = t === 1 ? 0 : (ease.at(Math.min(1, t + .0001)) - p) * 1e7 / duration
					paint(t === 1 ? rule.x ?? fromX : fromX + dx * p, t === 1 ? rule.y ?? fromY : fromY + dy * p,
						dx * rate, dy * rate, false, stamp)
					if (!active() || current !== turn || t < 1) return
					stop?.()
					stop = null
					if (!cancelled) notify('settled', index, values.slice(base))
				} catch (error) { fail(String(error)) }
			}
			if (duration) stop = clock.subscribe(tick)
			if (!cancelled) notify('release', index, sample)
			if (!duration) tick(now)
		} catch (error) { fail(String(error)) }
	}

	const touch: TouchInput = {
		down(_, x, y) {
			if (locked || tracking || !active()) return
			const regrab = !!stop
			interrupt()
			tracking = true
			px = x
			py = y
			x0 = x - values[base]
			y0 = y - values[base + 1]
			time = clock.now()
			if (regrab) {
				dragging = true
				paint(values[base], values[base + 1], 0, 0, true, time)
			}
		},
		move(x, y) {
			if (!tracking) return false
			if (!dragging && Math.max(Math.abs(x - px), Math.abs(y - py)) < 4) return false
			if (dragging && x === px && y === py) return true
			dragging = true
			const now = clock.now(), scale = now > time ? 1000 / (now - time) : 0
			const vx = (x - px) * scale, vy = (y - py) * scale
			px = x
			py = y
			time = now
			paint(x - x0, y - y0, vx, vy, true, now)
			return true
		},
		up(x, y) {
			if (x != null && y != null) touch.move(x, y)
			release(false)
		},
		cancel() { release(true) }
	}
	// #ifdef MP-WEIXIN
	if (onView) return attachWeixinPan(targets, plan, receive, touch, interrupt, onView, forced || !compatible, reason)
	// #endif
	if (typeof area.addEventListener !== 'function') throw new TypeError('手势区域无法接收触摸，请检查模板事件绑定')
	// #ifdef WEB
	const off = attachPointer(area, null, touch)
	if (off) return { path: forced ? 'script' : 'web', reason: forced ? reason : null, dispose() { interrupt(); off.dispose() } }
	// #endif
	const remove = listenTouches(area, touch)
	return { path: 'script', reason, dispose() { interrupt(); remove.dispose() } }
}
