import type { Clock } from '../core/clock'
import { listenTouches } from './contact'
// #ifdef MP-WEIXIN
import { attachWeixin } from '../platform/weixin/weixin-drag'
// #endif
// #ifdef WEB
import { attachPointer } from '../platform/web/pointer'
// #endif
import { bounded, snapped, drawDrag, type DragPlan, type Input, type Gesture } from './drag-plan'

// 这组公式和 iOS 手势层保持一致。惯性减速度为 6000 px/s²，低于 120 px/s 只吸附。
function stretch(plan: DragPlan, raw: number) {
	const edge = bounded(plan, raw)
	const over = (raw - edge) * .4
	const limit = plan.overshoot
	return limit ? edge + limit * over / (limit + Math.abs(over)) : edge
}

export function destination(plan: DragPlan, position: number, speed: number) {
	const coast = plan.inertia && Math.abs(speed) >= 120 && bounded(plan, position) === position
	const to = snapped(plan, position + (coast ? speed * Math.abs(speed) / 12000 : 0))
	const spring = position !== bounded(plan, position)
	const duration = spring ? 380 : coast ? Math.max(80, Math.min(320, Math.abs(speed) / 6)) : 160
	return { to, spring, duration }
}

/** 无原生插件时，跟手直接写合成属性，仅在松手阶段订阅时钟。 */
export function attachTouches(area: UniElement, plan: DragPlan, input: Input, clock: Clock,
	fail: (cause: unknown) => void, onView?: (command: string) => void, forced = false): Gesture {
	const x = plan.axis === 'x'
	let position = plan.initial
	let last = position
	let initial = position
	let finger: number | null = null
	let start = 0, cross = 0, base = 0, previous = 0, stamp = 0, speed = 0
	let dragging = false
	let settling: (() => void) | null = null
	let revision = 0
	let contact: ReturnType<typeof listenTouches> | null = null

	function stop() {
		revision++
		settling?.()
		settling = null
		finger = null
		dragging = false
	}

	function paint(next: number) {
		const run = revision
		try {
			drawDrag(plan, next)
		} catch (cause) {
			// 失效节点不能在松手后的每帧重试。只清理仍持有写入权的这一轮。
			if (revision === run) fail(cause)
			throw cause
		}
		if (revision !== run) return
		position = next
		const value = snapped(plan, next)
		if (value === last) return
		last = value
		if (plan.changes) input('change', value, 0)
	}

	function settle(velocity: number) {
		const from = position
		const { to, spring, duration } = destination(plan, from, velocity)
		const started = clock.now()
		const run = revision
		if (from === to) {
			input('complete', to, 0)
			return
		}
		settling = clock.subscribe(now => {
			if (run !== revision) return
			const t = Math.max(0, Math.min(1, (now - started) / duration))
			const progress = spring ? 1 - Math.exp(-7 * t) * (Math.cos(10 * t) + .7 * Math.sin(10 * t))
				: 1 - (1 - t) ** 2
			try {
				paint(t === 1 ? to : from + (to - from) * progress)
			} catch (cause) {
				// onChange 也可能抛错，或已经在回调中重新接管。
				if (run === revision) stop()
				throw cause
			}
			if (run === revision && t === 1) {
				stop()
				input('complete', to, 0)
			}
		})
	}

	function down(id: number, clientX: number, clientY: number) {
		if (finger !== null) return
		const wasMoving = !!settling
		stop()
		finger = id
		initial = position
		start = previous = x ? clientX : clientY
		cross = x ? clientY : clientX
		stamp = clock.now()
		speed = 0
		// 重抓越界中的把手，反解阻尼，避免下一次移动再压缩一遍。
		const edge = bounded(plan, position)
		const extra = position - edge
		const limit = plan.overshoot
		base = extra && limit > Math.abs(extra) ? edge + extra * limit / (.4 * (limit - Math.abs(extra))) : position
		if (wasMoving) {
			dragging = true
			input('start', last, 0)
		}
	}

	function move(clientX: number, clientY: number) {
		if (finger === null) return false
		const main = x ? clientX : clientY
		const delta = main - start
		const side = (x ? clientY : clientX) - cross
		const run = revision
		if (!dragging) {
			if (Math.max(Math.abs(delta), Math.abs(side)) < 4) return false
			if (Math.abs(side) > Math.abs(delta)) { stop(); return false }
			dragging = true
			input('start', last, 0)
			if (run !== revision) return false
		}
		const now = clock.now()
		if (now > stamp) speed = (main - previous) * 1000 / (now - stamp)
		stamp = now
		previous = main
		paint(stretch(plan, base + delta))
		return true
	}

	function up() {
		if (finger === null) return
		const started = dragging
		stop()
		if (!started) return
		const run = revision
		const velocity = clock.now() - stamp > 80 ? 0 : speed
		input('release', last, velocity)
		if (run === revision) settle(velocity)
	}

	function cancel() {
		const started = dragging
		stop()
		if (!started) return
		position = last = snapped(plan, initial)
		drawDrag(plan, position)
		input('cancel', last, 0)
	}

	const driver: Gesture = {
		set(value) {
			contact?.reset()
			stop()
			position = last = value
			drawDrag(plan, position)
		},
		dispose() {
			stop()
			contact?.dispose()
			contact = null
			return position
		}
	}
	try {
		// #ifdef MP-WEIXIN
		if (onView) return attachWeixin(plan, input, onView, forced, { down, move, up, cancel }, driver)
		if (typeof area.addEventListener !== 'function') throw new Error('微信拖动需要绑定 motion-drag.wxs 和 onView')
		// #endif
		// #ifdef WEB
		contact = attachPointer(area, x, { down, move, up, cancel })
		if (contact) return { ...driver, path: 'web' }
		// #endif
		contact = listenTouches(area, { down, move, up, cancel })
	} catch (error) {
		driver.dispose()
		throw error
	}
	return driver
}
