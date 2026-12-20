import { axisTracker } from './axis-input'
import { clock } from '../core/clock'
import { listenTouches, type TouchInput } from './contact'
import type { ExecutionPath } from '../types'
// #ifdef WEB
import { attachPointer } from '../platform/web/pointer'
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
	/** 视图层无法直接联动插槽时，在两端带内提供连续位置，单位为 px。 */
	edgeBand?: number
	/** 从末端向起点绘制色条并取档。 */
	flipped?: boolean
	/** 色条随进度淡入，默认整条平移。 */
	fade?: boolean
	/** 本控件下一次原生拖动的刷新率偏好，省略时继承 Motion 全局策略。 */
	preferHighFrameRate?: boolean
	/** 重新抓住越界把手时的可见延伸。 */
	stretch?: number
	/** 按压拉长后把手实际可移动的距离。 */
	travel?: number
	/** 热区宽高与有效行程的差，触下时复核父级布局。 */
	inset: number
}

/** 屏幕报告的上限及本次拖动中的更新回调、触点交付频率。三者均不代表实测上屏帧率。 */
export interface FollowCadence {
	maximum: number
	updates: number
	touches: number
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
	cadence?: FollowCadence
}

export interface FollowDriver {
	readonly path: ExecutionPath
	/** 原生端通过同一个手势编号接入联动。脚本端直接订阅绘制坐标。 */
	readonly id?: string
	observe?(paint: (position: number) => void): () => void
	sync(plan: FollowPlan): boolean
	dispose(): void
}

export type AttachFollow = (area: UniElement, thumb: UniElement, fill: UniElement, plan: FollowPlan,
	receive: (sample: FollowSample) => void) => FollowDriver | null

/** 控件负责按压外观、数轴、受控写回和收尾。执行层同步移动把手和填充，或随进度淡入填充。 */
export const attachFollow: AttachFollow = (area, thumb, fill, initial, receive) => {
	const horizontal = initial.axis === 'x'
	const axis = horizontal ? 'X' : 'Y'
	let plan = initial
	let disposed = false, held = false, dragging = false, tracking = false
	let serial = 0, origin = 0, side = 0, base = 0, raw = 0, position = 0
	const tracker = axisTracker({
		slop: initial.slop, minDistance: 1, minInterval: 5, windowMs: 90,
		// #ifdef APP-ANDROID
		filterRelease: initial.thumbOnly,
		// #endif
	})
	let stamp = 0, size = initial.length
	let pending: { x: number, y: number, time: number, up: boolean } | null = null
	let measuring = false, startEdge = 0
	let last = -1, rendered = NaN, offset = NaN
	let path: ExecutionPath = 'script'
	let observer: ((position: number) => void) | undefined

	function paint(px: number) {
		position = Math.max(0, Math.min(size, px))
		const ratio = position / size
		const travel = plan.travel == null ? position : ratio * (size + plan.travel - plan.length)
		const start = plan.fade ? ratio : plan.flipped ? position : position - size
		if (rendered !== travel) thumb.style.setProperty('transform', 'translate' + axis + '(' + travel + 'px)')
		if (offset !== start) {
			if (plan.fade) fill.style.setProperty('opacity', String(start))
			else fill.style.setProperty('transform', 'translate' + axis + '(' + start + 'px)')
		}
		rendered = travel
		offset = start
		const steps = plan.length / plan.step
		const value = (plan.flipped ? 1 - position / size : position / size) * steps
		last = Math.round(value + Math.min(1e-9, 2 * Number.EPSILON * steps))
		observer?.(position)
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
		receive({ revision: plan.revision, phase, position, raw, length: size, speed: tracker.speed, age: tracker.age(now) })
	}

	function move(x: number, y: number, now: number, up = false) {
		const main = (horizontal ? x : y) - origin
		const cross = (horizontal ? y : x) - side
		const first = !dragging
		if (!tracker.move(main, cross, now, up) || (!held && tracker.along)) {
			const yieldToScroll = held
			reset()
			if (yieldToScroll) emit('yield', now)
			return false
		}
		if (!tracker.along) return false
		dragging = true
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
		if (!Number.isFinite(size) || size <= 0) return unavailable()
		startEdge = horizontal ? box.left : box.top
		const distance = origin - startEdge - plan.inset / 2
		const cross = side - (horizontal ? box.top + box.height / 2 : box.left + box.width / 2)
		try { paint(plan.position * size / plan.length) } catch { return unavailable() }
		base = position + (plan.stretch ?? 0)
		held = !!plan.fade || Math.abs(distance - base) <= plan.inset / 2 && Math.abs(cross) <= plan.inset / 2
		raw = held ? base : distance
		measuring = false
		if (held) emit('hold', stamp)
		const point = pending
		pending = null
		if (!tracking || !point) return
		move(point.x, point.y, point.time, point.up)
		if (point.up) end(point.time, false)
	}

	const input: TouchInput = {
		down(_, x, y) {
			if (disposed) return
			reset()
			tracking = measuring = true
			stamp = clock.now()
			tracker.reset(stamp)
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
			if (!measuring) return move(x, y, clock.now())
			pending = { x, y, time: clock.now(), up: false }
			return false
		},
		up(x, y) {
			if (!tracking) return
			const now = clock.now()
			if (measuring) {
				const initialX = horizontal ? origin : side, initialY = horizontal ? side : origin
				pending = { x: x ?? pending?.x ?? initialX, y: y ?? pending?.y ?? initialY, time: now, up: true }
				return
			}
			if (x != null && y != null) move(x, y, now, true)
			end(now, false)
		},
		cancel() { end(clock.now(), true) }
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
		observe(paint) {
			observer = paint
			paint(position)
			return () => { if (observer === paint) observer = undefined }
		},
		sync(next) {
			if (disposed || next.axis !== plan.axis || next.fade !== plan.fade) return false
			if (next.revision < plan.revision) return true
			if (next.revision !== plan.revision) {
				reset()
				contact?.reset()
			}
			if (tracking) {
				if (next.fade && !measuring && next.length === size) {
					// 按压会改变把手宽度，不能用上次跨档的位置覆盖手指的连续位置。
					plan = next
					if (!dragging) base = raw = next.position
					paint(dragging ? position : next.position)
					return true
				}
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
			observer = undefined
			reset()
			contact?.dispose()
			contact = null
		}
	}
}
