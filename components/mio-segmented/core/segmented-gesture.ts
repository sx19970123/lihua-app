// 分段器·手势：方向判定、滑块拖动、速度采样、松手选段与到位轻震
import { DRAG_SLOP, findTouch, smoothDragVelocity, touchHasEnded } from '@/utils/mio/components/touch'
import { damp, rubberDistance } from '@/utils/mio/damping'
import { haptic } from '@/utils/mio/haptic'
import type { SegmentedContext } from '../segmented-context'
// #ifdef WEB
import { createSegmentedPointer } from './platform/web'
// #endif

type Point = { screenX?: number, screenY?: number, clientX: number, clientY: number }

// 拖过尽头时越界量的阻尼
const OVER_DRAG = 0.3
// 滑块沿主轴两端各放宽的触摸范围（px）。
export const THUMB_HIT_MARGIN = 4
const VELOCITY_DECAY_MS = 96
const PROJECTION_MS = 85

export type SegmentedGesture = {
	onPointerDown : (event: PointerEvent, i: number) => void
	onTouchStart : (e : UniTouchEvent) => void
	onTouchMove : (e : UniTouchEvent) => void
	onTouchEnd : (e : UniTouchEvent) => void
	onTouchCancel : (e ?: UniTouchEvent, settle ?: boolean) => void
	rebase : (ratio?: number) => void
}

export const createSegmentedGesture = (ctx : SegmentedContext) : SegmentedGesture => {
	let startX = 0
	let startY = 0
	let lockPosition : number | null = null
	let baseOffset = 0
	let heldPull = 0
	let heldOver = 0
	let dragging : boolean | null = null
	let startClient = 0
	let hitStart = 0, hitEnd = 0
	// 跟踪滑块真实移动时的末速度，手指停住后连续衰减。
	let velMs = 0
	let lastOffset = 0
	let trackT = 0
	let originMeasurement: Promise<void> | null = null
	let waitingForOrigin = false
	let lastX = 0, lastY = 0

	// 到位轻震：滑块最近段每变一下；松手目标不同于已震位置再补一下（fling 越段）。点选不震
	let tickIndex = -1
	const tick = () : void => {
		if (ctx.config.haptic.value) haptic('light')
	}

	// 在可用段位中找离投影最近的一个；等距时顺着手势方向，停住时优先当前段。
	const nearestEnabled = (position: number, direction: number): number => {
		let best = ctx.index.value
		let nearest = Infinity
		ctx.items.value.forEach((item, i) => {
			if (item.disabled) return
			const distance = Math.abs(i - position)
			if (distance < nearest || (distance === nearest && (direction > 0 || (direction === 0 && i === ctx.index.value)))) {
				nearest = distance
				best = i
			}
		})
		return best
	}

	// 只记录触下的可见边界，确定轴向拖动后再接管弹簧。
	const begin = (id: number, t: Point) => {
		// 旧触区移除后可能收不到松手。新的单指按压取代旧会话。
		if (ctx.dragTouchId != null) onTouchCancel()
		ctx.blockTap = ctx.hidden.value || ctx.config.disabled.value
		if (ctx.blockTap) return
		ctx.dragTouchId = id
		// 未选中或当前项禁用时仍要识别这次轻点，换项后丢弃旧点击。
		if (!ctx.canDrag.value) {
			dragging = false
			if (!ctx.ready.value || ctx.segmentLength.value <= 0) ctx.layout.measure()
			return
		}
		lastX = startX = t.screenX ?? t.clientX
		lastY = startY = t.screenY ?? t.clientY
		dragging = null
		lockPosition = null
		velMs = 0
		trackT = Date.now()
		startClient = ctx.props.vertical ? t.clientY : t.clientX
		const x0 = ctx.motion.visualOffset()
		const length = ctx.segmentLength.value
		const bounds = ctx.thumbBounds.value
		hitStart = bounds.start / length
		hitEnd = bounds.end / length
		tickIndex = nearestEnabled(x0 / length, 0)
		originMeasurement = ctx.layout.measure(true)
	}

	// move 和 end 共用同一换算：有些平台最后一段位移只在松手事件里送达。
	const dragTo = (position: number, now: number) => {
		if (lockPosition == null) return
		const length = ctx.segmentLength.value
		const maxOffset = (ctx.items.value.length - 1) * length
		const raw = baseOffset + position - lockPosition
		const bounded = Math.max(0, Math.min(maxOffset, raw))
		const over = raw - bounded
		let x: number
		// 必要动效到边即停，反向时从当前触点跟手。
		if (ctx.config.essential.value) {
			x = bounded
			if (over !== 0) {
				lockPosition = position
				baseOffset = x
			}
		} else if (heldPull * over <= 0) {
			heldPull = 0
			x = bounded + damp(over, OVER_DRAG)
		} else if (Math.abs(over) < Math.abs(heldPull)) {
			// 重抓后向内拖只消耗可见拉伸量。
			x = bounded + Math.sign(over) * rubberDistance(Math.abs(over), ctx.thumbBounds.value.limit, 1)
		} else {
			x = bounded + heldOver + damp(over - heldPull, OVER_DRAG)
		}
		const previous = ctx.dragOffset.value ?? baseOffset
		if (x === previous) return
		ctx.dragOffset.value = x
		const dt = now - trackT
		if (dt > 0) {
			// 接管时反算出的弹簧位移可能远大于手指位移，不能用于预测松手速度。
			const sample = heldPull ? bounded + ctx.thumbBounds.value.pull : x
			velMs = smoothDragVelocity(velMs, (sample - lastOffset) / dt, dt)
			lastOffset = sample
			trackT = now
		}
		const near = nearestEnabled(x / length, x - previous)
		if (near !== tickIndex) {
			tickIndex = near
			tick()
		}
	}

	// 以可见拉伸量为抓取基准，保留阻尼曲线所需的原始越界量。
	const anchor = (cur: number) => {
		heldPull = ctx.thumbBounds.value.pull
		const bounded = Math.max(0, Math.min((ctx.items.value.length - 1) * ctx.segmentLength.value, cur))
		heldOver = cur - bounded
		baseOffset = bounded + (heldPull || heldOver / OVER_DRAG)
		lastOffset = heldPull ? baseOffset : cur
	}

	// 容器变化后按段位保留进度，从当前手指位置继续一比一拖动。
	const rebase = (ratio = 1) => {
		if (!dragging || ctx.dragOffset.value == null) return
		const offset = ctx.dragOffset.value * ratio
		ctx.dragOffset.value = ctx.config.essential.value
			? Math.max(0, Math.min((ctx.items.value.length - 1) * ctx.segmentLength.value, offset))
			: offset
		lockPosition = ctx.props.vertical ? lastY : lastX
		velMs *= ratio
		anchor(ctx.dragOffset.value)
	}

	// 方向锁定后等待容器坐标，再按触下时的可见边界接管。
	const trackPoint = (x: number, y: number, now: number) => {
		const length = ctx.segmentLength.value
		if (length <= 0 || ctx.config.disabled.value || dragging === false) return
		// 量测还在途中时也要记住首次越过阈值的方向，避免后续转向改变归属。
		if (lockPosition == null) {
			const dx = x - startX, dy = y - startY
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= DRAG_SLOP) return
			ctx.pressIdx.value = -1
			ctx.blockTap = true
			const along = ctx.props.vertical ? dy : dx
			if (Math.abs(along) <= Math.abs(ctx.props.vertical ? dx : dy)) {
				dragging = false
				return
			}
			lockPosition = (ctx.props.vertical ? startY : startX) + Math.sign(along) * DRAG_SLOP
		}
		if (dragging == null) {
			// 用新量测的容器原点和触下时的可见边界判定，动画途中也能抓住。
			const origin = ctx.groupStart
			if (origin == null) return
			dragging = startClient >= origin + hitStart * length - THUMB_HIT_MARGIN &&
				startClient <= origin + hitEnd * length + THUMB_HIT_MARGIN
			if (!dragging) return
			const cur = ctx.motion.visualOffset()
			anchor(cur)
			ctx.motion.stop()
			ctx.dragOffset.value = cur
		}
		dragTo(ctx.props.vertical ? y : x, now)
	}

	// 新一轮单指按压允许点击，额外手指不重置主触点。
	const onTouchStart = (e: UniTouchEvent) => {
		if (e.touches.length > 1) return
		const p = e.changedTouches[0] ?? e.touches[0]
		if (p) begin(p.identifier, p)
	}

	// 跟手阶段按屏幕坐标计算位移，避免页面滚动改变参考点。
	const move = (p: Point) => {
		lastX = p.screenX ?? p.clientX
		lastY = p.screenY ?? p.clientY
		trackPoint(lastX, lastY, Date.now())
	}

	// 只拦截已由滑块接管的移动。
	const onTouchMove = (e: UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id == null || waitingForOrigin) return
		const p = findTouch(e.changedTouches, id) ?? findTouch(e.touches, id)
		if (p) move(p)
		if (dragging) e.preventDefault()
	}

	// 只处理主触点的松手，缺少末点时沿用最后一次移动。
	const onTouchEnd = (e: UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id != null && !touchHasEnded(e, id)) return
		return release(id == null ? null : findTouch(e.changedTouches, id), e)
	}

	// 按松手瞬间的位置与速度选段，系统取消不会走到这里。
	const release = async (p: Point | null, e?: UniTouchEvent) => {
		const id = ctx.dragTouchId
		ctx.pressIdx.value = -1
		if (id == null || waitingForOrigin) return
		if (ctx.config.disabled.value) { onTouchCancel(); return }
		const x = p?.screenX ?? p?.clientX ?? lastX, y = p?.screenY ?? p?.clientY ?? lastY
		const releasedAt = Date.now()
		trackPoint(x, y, releasedAt)
		if (dragging) e?.preventDefault()
		// 极快的甩动可能在首个布局回调前已松手。保留末点和松手时间，只补判这次手势。
		if (dragging == null && ctx.groupStart == null && originMeasurement != null
			&& Math.max(Math.abs(x - startX), Math.abs(y - startY)) > DRAG_SLOP) {
			const measurement = originMeasurement
			waitingForOrigin = true
			await measurement
			if (originMeasurement !== measurement || ctx.dragTouchId !== id) return
			waitingForOrigin = false
			trackPoint(x, y, releasedAt)
		}
		originMeasurement = null
		ctx.dragTouchId = null
		// 未成拖动（轻点/纵向让位/没按在滑块上）：动画没停过，无需复位
		if (dragging !== true || ctx.segmentLength.value <= 0) {
			dragging = null
			return
		}
		dragging = null
		const cur = ctx.dragOffset.value != null ? ctx.dragOffset.value : ctx.index.value * ctx.segmentLength.value
		const length = ctx.segmentLength.value
		const freshness = Math.max(0, 1 - (releasedAt - trackT) / VELOCITY_DECAY_MS)
		const vel = velMs * freshness * freshness
		// 预测短时间惯性，在当前位置前后最多预看 0.65 段，避免快甩意外跨过多段。
		const lead = 0.65 * Math.tanh((vel * PROJECTION_MS) / (0.65 * length))
		const target = nearestEnabled(cur / length + lead, vel)
		ctx.motion.commit(target, vel * 1000)
		if (target !== tickIndex) {
			tickIndex = target
			tick()
		}
	}

	// 重排或失焦时一起释放等待量测的旧输入。
	const onTouchCancel = (e ?: UniTouchEvent, settle : boolean = true) => {
		const id = ctx.dragTouchId
		if (e != null && id != null && e.changedTouches.length > 0 && findTouch(e.changedTouches, id) == null) return
		if (id != null) ctx.blockTap = true
		// #ifdef WEB
		pointer.reset()
		// #endif
		waitingForOrigin = false
		originMeasurement = null
		ctx.dragTouchId = null
		ctx.pressIdx.value = -1
		dragging = null
		if (ctx.dragOffset.value != null) {
			if (settle) ctx.motion.commit(ctx.index.value, 0, false)
			else ctx.dragOffset.value = null
		}
	}
	// #ifdef WEB
	const pointer = createSegmentedPointer(ctx, begin, move, release)
	// #endif
	// 鼠标不能抢占按住的手指。上次已经松手但还在等量测时，新输入优先。
	const onPointerDown = (event: PointerEvent, i: number) => {
		// #ifdef WEB
		if (ctx.dragTouchId == null || waitingForOrigin) pointer.down(event, i)
		// #endif
	}
	return { onPointerDown, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, rebase }
}
