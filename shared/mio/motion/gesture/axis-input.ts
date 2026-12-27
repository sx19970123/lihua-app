import { clock } from '../core/clock'

export interface AxisSample {
	delta: number
	along: boolean
	speed: number
	age: number
	released: boolean
}

interface AxisOptions {
	vertical?: () => boolean
	slop: number
	/** 速度取样窗口和最小有效位移，单位分别为 ms 和 px。 */
	windowMs: number
	minDistance?: number
	minInterval?: number
	/** 保留松手位置，但不让抬手时的小幅回偏覆盖拖动速度。 */
	filterRelease?: boolean
	start(x: number, y: number): boolean
	/** 只有调用方已经取得拖动权才阻止滚动。 */
	sample(frame: AxisSample): boolean
	cancel(): void
}

/** 单轴跟手的方向判定与速度过滤。半程折返立即舍弃相反方向的速度。 */
export function axisTracker(options: Pick<AxisOptions, 'slop' | 'windowMs' | 'minDistance' | 'minInterval' | 'filterRelease'>) {
	let along = false
	let stamp = 0, previous = 0, speed = 0
	function reset(now: number) {
		stamp = now
		previous = speed = 0
		along = false
	}
	function move(delta: number, cross: number, now: number, released = false) {
		const distance = delta - previous
		// 与 Android MotionFollow 一致，按半个速度平滑窗口估算回偏，最多容许两倍起拖距离。
		// 保留上一次测速时间，停留仍会消耗惯性。调用方继续使用本次的真实坐标。
		if (released && options.filterRelease && along && speed * distance < 0 &&
			Math.abs(distance) <= Math.min(2 * options.slop, Math.max(options.slop, Math.abs(speed) * 8))) return true
		if (!along && Math.max(Math.abs(delta), Math.abs(cross)) > options.slop) {
			if (Math.abs(cross) >= Math.abs(delta)) return false
			along = true
		}
		const dt = now - stamp
		if (distance && Math.abs(distance) >= (options.minDistance ?? 0)) {
			if (dt > 0 && dt >= (options.minInterval ?? 0)) {
				const current = distance / dt
				const keep = dt > options.windowMs || speed * current <= 0 ? 0 : Math.pow(.7, dt / 16)
				speed = speed * keep + current * (1 - keep)
				stamp = now
				previous = delta
			} else if (speed * distance < 0) speed = 0
		}
		return true
	}
	return { reset, move, get along() { return along }, get speed() { return speed },
		age: (now: number) => Math.max(0, now - stamp) }
}

/** 需要动态命中、插槽或逐次布局的轨道通过模板接入 Motion，允许异步量测期间缓存最后一次输入。 */
export function createAxisInput(options: AxisOptions) {
	const tracker = axisTracker(options)
	let id: number | null = null
	let origin = 0, side = 0, delta = 0
	let vertical = false
	let lastTouch = -Infinity
	function reset() {
		id = null
		// #ifdef WEB
		if (mouse) {
			mouse = false
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', cancel)
		}
		// #endif
	}
	function cancel() {
		if (id == null) return
		reset()
		options.cancel()
	}
	function start(key: number, x: number, y: number) {
		if (!Number.isFinite(x) || !Number.isFinite(y) || !options.start(x, y)) return false
		id = key
		vertical = !!options.vertical?.()
		origin = vertical ? y : x
		side = vertical ? x : y
		delta = 0
		tracker.reset(clock.now())
		return true
	}
	function update(point: { clientX: number, clientY: number } | undefined, released: boolean) {
		const now = clock.now()
		if (point && Number.isFinite(point.clientX) && Number.isFinite(point.clientY)) {
			delta = (vertical ? point.clientY : point.clientX) - origin
			const cross = (vertical ? point.clientX : point.clientY) - side
			if (!tracker.move(delta, cross, now, released)) { cancel(); return false }
		}
		if (released) reset()
		return options.sample({ delta, along: tracker.along, speed: tracker.speed, age: tracker.age(now), released })
	}
	function find(list: UniTouchEvent['touches']) {
		for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i]
	}
	function touchStart(event: UniTouchEvent) {
		lastTouch = clock.now()
		if (event.touches.length > 1) return
		const p = event.changedTouches[0] ?? event.touches[0]
		if (p) start(p.identifier, p.clientX, p.clientY)
	}
	function touchMove(event: UniTouchEvent) {
		if (id == null) return
		const p = find(event.changedTouches) ?? find(event.touches)
		if (p && update(p, false)) event.preventDefault()
	}
	function touchEnd(event: UniTouchEvent, cancelled: boolean) {
		lastTouch = clock.now()
		if (id == null) return
		const p = find(event.changedTouches)
		// 另一指离开时保持当前触点。最后一指缺少编号时只使用已知位移。
		if (!p && event.touches.length && (event.changedTouches.length || find(event.touches))) return
		if (cancelled) cancel()
		else update(p, true)
	}
	// #ifdef WEB
	let mouse = false
	function mouseMove(event: MouseEvent) { update(event, false) }
	function mouseUp(event: MouseEvent) { if (event.button === 0) update(event, true) }
	// #endif
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (id != null || event.button !== 0 || clock.now() - lastTouch < 700 || !start(0, event.clientX, event.clientY)) return
		mouse = true
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', cancel)
		// #endif
	}
	return { touchStart, touchMove, touchEnd, mouseDown, reset }
}

/** 仅在原生手势未接管时安装兼容输入，解绑沿用各端返回的监听句柄。 */
export function listenAxisTouches(area: UniElement, input: ReturnType<typeof createAxisInput>) {
	const off: (() => void)[] = []
	/** 事件和句柄成对保存，部分安装失败也能安全撤销。 */
	function listen(name: string, callback: (event: UniTouchEvent) => void) {
		const token = area.addEventListener(name, callback)
		off.push(() => area.removeEventListener(name, token ?? callback))
	}
	/** 手势的取消和结算由持有拖动状态的组件负责。 */
	function remove() { off.splice(0).forEach(stop => stop()) }
	try {
		listen('touchstart', input.touchStart)
		listen('touchmove', input.touchMove)
		listen('touchend', event => input.touchEnd(event, false))
		listen('touchcancel', event => input.touchEnd(event, true))
	} catch (error) { remove(); throw error }
	return remove
}
