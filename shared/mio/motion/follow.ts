import { listenTouches, type TouchInput } from './contact'
import type { ExecutionPath } from './types'
// #ifdef WEB
import { attachPointer } from './pointer'
// #endif

/** 内部控件在松手后自行吸附、回弹和提交。跟手时仍使用相同的 WXS 联动计划。 */
export interface FollowPlan {
	/** 外部接管、禁用或量程变化时废弃旧手势。 */
	revision: number
	axis: 'x' | 'y'
	length: number
	position: number
	step: number
	slop: number
	/** 只允许抓住把手拖动，空轨仍接受点选。 */
	thumbOnly?: boolean
	/** 静止时按轨道百分比定位，随父容器布局变化。 */
	relative?: boolean
	/** 从末端向起点绘制色条并取档。 */
	flipped?: boolean
	/** 色条随进度淡入，默认整条平移。 */
	fade?: boolean
	/** 重新抓住越界把手时的可见延伸。 */
	stretch?: number
	/** 按压拉长后把手实际可移动的距离。 */
	travel?: number
	/** 热区宽高与有效行程的差，触下时复核父级布局。 */
	inset: number
}

export type FollowSample = { revision: number, phase: 'unavailable' } | {
	revision: number
	phase: 'hold' | 'move' | 'release' | 'cancel' | 'yield' | 'tap'
	/** 当前位置与未经阻尼的手指位置均以 px 计。 */
	position: number
	raw: number
	length: number
	/** 最近采样速度为 px/ms，停留时间为 ms。 */
	speed: number
	age: number
}

export interface FollowDriver {
	readonly path: ExecutionPath
	sync(plan: FollowPlan): boolean
	dispose(): void
}

export type AttachFollow = (area: UniElement, thumb: UniElement, fill: UniElement, plan: FollowPlan,
	receive: (sample: FollowSample) => void) => FollowDriver | null

/** 控件负责按压外观、数轴、受控写回和收尾。执行层只接管连续的两层平移。 */
export const attachFollow: AttachFollow = (area, thumb, fill, initial, receive) => {
	const horizontal = initial.axis === 'x'
	const axis = horizontal ? 'X' : 'Y'
	let plan = initial
	let disposed = false, held = false, dragging = false, tracking = false
	let serial = 0, origin = 0, side = 0, base = 0, raw = 0, position = 0
	let previous = 0, stamp = 0, speed = 0, size = initial.length
	let pending: { x: number, y: number, time: number, up: boolean } | null = null
	let measuring = false, startEdge = 0
	let last = -1, rendered = NaN, offset = NaN
	let path: ExecutionPath = 'script'

	function paint(px: number) {
		position = Math.max(0, Math.min(size, px))
		const start = plan.flipped ? position : position - size
		if (rendered !== position) thumb.style.setProperty('transform', 'translate' + axis + '(' + position + 'px)')
		if (offset !== start) fill.style.setProperty('transform', 'translate' + axis + '(' + start + 'px)')
		rendered = position
		offset = start
		const steps = plan.length / plan.step
		const value = (plan.flipped ? 1 - position / size : position / size) * steps
		last = Math.round(value + Math.min(1e-9, 2 * Number.EPSILON * steps))
	}

	function reset() {
		serial++
		measuring = tracking = held = dragging = false
		pending = null
	}

	function unavailable() {
		if (disposed) return
		reset()
		receive({ phase: 'unavailable', revision: plan.revision })
	}

	function emit(phase: Exclude<FollowSample['phase'], 'unavailable'>, now: number) {
		receive({ revision: plan.revision, phase, position, raw, length: size, speed, age: Math.max(0, now - stamp) })
	}

	function move(x: number, y: number, now: number) {
		const main = (horizontal ? x : y) - origin
		const cross = (horizontal ? y : x) - side
		const dt = now - stamp, delta = main - previous
		if (Math.abs(delta) >= 1 && dt >= 5) {
			const v = delta / dt
			const keep = dt > 90 || speed * v <= 0 ? 0 : Math.pow(.7, dt / 16)
			speed = speed * keep + v * (1 - keep)
			previous = main
			stamp = now
		} else if (Math.abs(delta) >= 1 && speed * delta < 0) speed = 0
		const first = !dragging
		if (first) {
			if (Math.max(Math.abs(main), Math.abs(cross)) <= plan.slop) return false
			if (!held || Math.abs(cross) >= Math.abs(main)) {
				const yieldToScroll = held
				reset()
				if (yieldToScroll) emit('yield', now)
				return false
			}
			dragging = true
		}
		const tick = last, outside = raw !== position, edge = position === 0 || position === size
		raw = base + main
		try { paint(raw) } catch { unavailable(); return false }
		if (first || tick !== last || outside || raw !== position || edge !== (position === 0 || position === size)) {
			emit('move', now)
		}
		return true
	}

	function end(now: number, cancelled: boolean) {
		if (!tracking) return
		const phase = held ? cancelled ? 'cancel' : 'release' : 'tap'
		reset()
		if (!cancelled || phase !== 'tap') emit(phase, now)
	}

	function measure(box: { left: number, top: number, width: number, height: number }) {
		if (!box || !(box.width > 0 && box.height > 0)) return unavailable()
		size = (horizontal ? box.width : box.height) - plan.inset
		if (size <= 0) return unavailable()
		startEdge = horizontal ? box.left : box.top
		const distance = origin - startEdge - plan.inset / 2
		const cross = side - (horizontal ? box.top + box.height / 2 : box.left + box.width / 2)
		try { paint(plan.position * size / plan.length) } catch { return unavailable() }
		base = position + (plan.stretch ?? 0)
		held = Math.abs(distance - base) <= plan.inset / 2 && Math.abs(cross) <= plan.inset / 2
		raw = held ? base : distance
		measuring = false
		if (held) emit('hold', stamp)
		const point = pending
		pending = null
		if (!tracking || !point) return
		move(point.x, point.y, point.time)
		if (point.up) end(point.time, false)
	}

	const input: TouchInput = {
		down(_, x, y) {
			if (disposed) return
			reset()
			tracking = measuring = true
			stamp = Date.now()
			previous = speed = 0
			origin = horizontal ? x : y
			side = horizontal ? y : x
			const ticket = serial
			// #ifdef WEB
			if (typeof area.getBoundingClientRect === 'function') {
				measure(area.getBoundingClientRect())
				return
			}
			// #endif
			try {
				const reading = area.getBoundingClientRectAsync()
				if (!reading) return unavailable()
				reading.then(box => {
					if (ticket === serial) measure(box)
				}, () => { if (ticket === serial) unavailable() })
			} catch { unavailable() }
		},
		move(x, y) {
			if (!tracking) return false
			if (!measuring) return move(x, y, Date.now())
			pending = { x, y, time: Date.now(), up: false }
			return false
		},
		up(x, y) {
			if (!tracking) return
			const now = Date.now()
			if (measuring) {
				const initialX = horizontal ? origin : side, initialY = horizontal ? side : origin
				pending = { x: x ?? pending?.x ?? initialX, y: y ?? pending?.y ?? initialY, time: now, up: true }
				return
			}
			if (x != null && y != null) move(x, y, now)
			end(now, false)
		},
		cancel() { end(Date.now(), true) }
	}

	paint(plan.position)
	let contact: ReturnType<typeof listenTouches> | null = null
	// #ifdef WEB
	contact = attachPointer(area, horizontal, input)
	if (!contact) return null
	path = 'web'
	// #endif
	contact ??= listenTouches(area, input)
	return {
		path,
		sync(next) {
			if (disposed || next.axis !== plan.axis) return false
			if (next.revision < plan.revision) return true
			if (next.revision !== plan.revision) {
				reset()
				contact?.reset()
			}
			if (tracking) {
				if (!measuring && next.length !== size) {
					const ticket = serial
					plan = next
					size = next.length
					paint(next.position)
					// 布局移动时继续使用最初的抓取偏移，只在尺寸变化时重测。
					function shift(box: { left: number, top: number }) {
						if (ticket !== serial || plan !== next) return
						const edge = horizontal ? box.left : box.top
						base += startEdge - edge
						startEdge = edge
					}
					// #ifdef WEB
					if (typeof area.getBoundingClientRect === 'function') { shift(area.getBoundingClientRect()); return true }
					// #endif
					const reading = area.getBoundingClientRectAsync()
					if (!reading) return false
					reading.then(shift, () => { if (ticket === serial) unavailable() })
				}
				return true
			}
			size = next.length
			plan = next
			paint(next.position)
			return true
		},
		dispose() {
			disposed = true
			reset()
			contact?.dispose()
			contact = null
		}
	}
}
