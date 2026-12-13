// 手势：触点跟踪与速度采样、拖动仲裁、松手选目标
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
// #ifdef MP-WEIXIN
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import type { SheetDragPoint } from '../../shared/mio/sheet-scroll'
// #endif
import { rubber, rubberDistance, rubberSlope } from '@/utils/mio/damping'
import { provideSheetScroll } from '../../shared/mio/sheet-scroll'
import type { SheetContext } from '../sheet-context'
import { DOWN_RUBBER } from '../form/sheet-form'

// 松手后展开还是收起：速度超过 FLING_V（px/ms）顺速度方向，否则取离得近的一端；松手前超过 V_STALE（ms）没有移动视为停住
const FLING_V = 0.4
const V_STALE = 100
// 速度采样的最大间隔（ms）：与上一采样相隔更久（按住停顿）时上一采样不作数
const V_GAP = 40
// 头部带动面板的起拖阈值（px）：纵向位移超过它才算拖动
const CLAIM_SLOP = 3
// 内容区带动面板的锁定阈值（px）：纵向位移超过它才接管，接管点之前的位移不带动面板
export const LOCK = 8
// 点击容差（px）：带动面板后位移仍在容差内且不算快甩的，按点击处理
const TAP_SLOP = 8
const LIFT_STIFFNESS = 0.75

// #ifdef MP-WEIXIN
// 滚动正文由列表或刷新器优先处理，只有可操作的展开层允许下拉收起。
const canPullFromList = (ctx : SheetContext) : boolean => ctx.props.bodyScrollable === true &&
	ctx.props.closeOnContentDrag === true && ctx.canDrag.value && ctx.opened.value && !ctx.stackTouchBlocked.value
// #endif

export type SheetGesture = {
	scroll : ReturnType<typeof provideSheetScroll>
	onTouchStart : (e : UniTouchEvent) => void
	onTouchMove : (e : UniTouchEvent) => void
	onTouchEnd : (e : UniTouchEvent) => void
	// 系统打断（来电等）：回到当前目标
	onTouchCancel : (e ?: UniTouchEvent) => void
	// 头部、把手自身的 touchstart 先于面板触发，用它们标记触点起点
	onHeaderTouchStart : () => void
	onHandleTouchStart : () => void
}

export const createSheetGesture = (ctx : SheetContext) : SheetGesture => {
	let startY = 0
	let baseY = 0
	// 起拖时的露出高度：松手时据此判断这次触摸有没有真的拖动面板
	let baseH = 0
	// 起拖时面板是否停在关闭位
	let fromClosed = false
	let fromHeader = false
	let fromHandle = false
	let headerTouched = false
	let handleTouched = false
	// 松手速度：按下起全程统计，取最近两段位移的平均速度（px/ms，正值向下），用来选目标与回位
	let carryMs = 0
	let trackY = 0
	let trackT = 0
	let prevY = 0
	let prevT = 0
	let startX = 0
	let contentCanClaim = false
	let contentCanLift = false
	let contentLiftOrigin = 0
	let contentLiftAllowed = false
	// #ifdef MP-WEIXIN
	let fromList = false
	// #endif

	// 内部守卫发送视口坐标。列表的起点、移动与松手使用同一坐标系。
	const touchY = (p : UniTouch) : number => {
		// #ifdef MP-WEIXIN
		if (fromList) return p.clientY ?? p.screenY
		// #endif
		return p.screenY ?? p.clientY
	}

	const touchX = (p : UniTouch) : number => {
		// #ifdef MP-WEIXIN
		if (fromList) return p.clientX ?? p.screenX
		// #endif
		return p.screenX ?? p.clientX
	}

	// 事件时刻（ms）：小程序端取事件自带的时间戳，其余端取处理时刻
	const stampOf = (e : UniTouchEvent) : number => {
		// #ifdef MP-WEIXIN
		return typeof e.timeStamp === 'number' && e.timeStamp > 0 ? e.timeStamp : Date.now()
		// #endif
		// #ifndef MP-WEIXIN
		return Date.now()
		// #endif
	}

	// 速度采样：取最近两段位移的平均速度（px/ms，正值向下）；同一时刻的多次移动并作一次。
	// limit=采样间隔上限（ms）：相隔更久（按住停顿）时速度记 0
	const sample = (y : number, now : number, limit : number = V_GAP) => {
		if (now == trackT) {
			trackY = y
			return
		}
		const dt = now - trackT
		const inst = dt <= limit ? (y - trackY) / dt : 0
		carryMs = prevT > 0 && now - prevT <= limit ? (y - prevY) / (now - prevT) : inst
		prevY = trackY
		prevT = trackT
		trackY = y
		trackT = now
	}

	const onHeaderTouchStart = () => {
		headerTouched = true
	}

	const onHandleTouchStart = () => {
		handleTouched = true
	}

	// 松手后展开还是收起。v=松手速度（px/ms，正值向下）
	const pickOpen = (v : number) : boolean => {
		// 已拖到展开位：保持展开
		if (ctx.sheetY <= 0) {
			return true
		}
		const bottom = ctx.layout.yClosed()
		if (ctx.sheetY >= bottom) {
			return false
		}
		// 快甩：顺速度方向
		if (Math.abs(v) > FLING_V) {
			return v < 0
		}
		// 其余：离得近的一端
		const h = ctx.panelH.value - ctx.sheetY
		return h - ctx.closedH > ctx.panelH.value - h
	}

	// 微信列表下拉接管后，反推最多回到展开位。
	const dragLiftLimit = () : number => {
		// #ifdef MP-WEIXIN
		if (fromList) return 0
		// #endif
		return ctx.liftLimit.value
	}

	// 带动面板：冻结在途动画，冻结位即起拖基准，此后面板位移=手指相对 originY 的位移
	const claim = (originY : number) => {
		ctx.motion.stopAnims()
		baseY = ctx.sheetY
		const limit = dragLiftLimit()
		if (limit > 0 && ctx.lift.value > 0) {
			// 反解橡皮筋位移，重新抓住时从当前可见位置继续。
			const lift = Math.min(ctx.lift.value, limit * 0.99)
			baseY = -rubberDistance(lift, limit, LIFT_STIFFNESS)
		}
		baseH = ctx.panelH.value - ctx.sheetY
		fromClosed = ctx.phase === 'closed'
		startY = originY
		prevT = 0
		ctx.phase = 'drag'
		ctx.mode = 'sheet'
	}

	const bodyCanLift = () : boolean => {
		// #ifdef MP-WEIXIN
		// 只有静态正文能主动上提，滚动正文的上滑留给列表。
		return ctx.props.bodyScrollable === false
		// #endif
		// #ifndef MP-WEIXIN
		return ctx.props.bodyScrollable === false || scroll.atBottom.value
		// #endif
	}

	const onTouchStart = (e : UniTouchEvent) => {
		const peek = ctx.form.value.peek
		const canStart = !ctx.stackTouchBlocked.value && ctx.dragTouchId == null && (peek || (ctx.phase !== 'leave' && ctx.phase !== 'closed'))
		if (canStart) {
			fromHeader = headerTouched
			fromHandle = handleTouched
		}
		headerTouched = false
		handleTouched = false
		if (!canStart) {
			return
		}
		// #ifdef MP-WEIXIN
		if (e.touches.length > 1) return
		fromList = !fromHeader && ctx.props.bodyScrollable === true
		if (fromList && !canPullFromList(ctx)) return
		// #endif
		// 进场中触摸：面板先落到关闭位，这次触摸按停在关闭位处理
		if (ctx.motion.animating() && ctx.phase === 'closed') {
			ctx.motion.stopAnims()
			ctx.motion.writeY(ctx.layout.yClosed())
		}
		const t = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0]
		if (t == null) {
			return
		}
		ctx.dragTouchId = t.identifier
		startY = touchY(t)
		fromClosed = ctx.phase === 'closed'
		startX = touchX(t)
		contentCanClaim = scroll.atTop.value && scroll.canClose.value
		// 正文到达滚动边界后，可在同一次上滑里展开面板并进入阻尼。
		contentLiftAllowed = ctx.liftLimit.value > 0
		contentCanLift = contentLiftAllowed && bodyCanLift()
		contentLiftOrigin = startY
		trackY = startY
		trackT = stampOf(e)
		carryMs = 0
		prevT = 0
		ctx.mode = 'none'
		// 头部可直接抓住回弹中的面板；正文等方向明确后再决定是否接管。
		if (fromHeader && ctx.canDrag.value && ctx.lift.value > 0) {
			claim(startY)
		}
	}

	// 模式或刷新权限变化时放弃当前手势，松手也不能再提交关闭。
	const canContinue = () : boolean => {
		// #ifdef MP-WEIXIN
		if (!fromHeader && fromList !== ctx.props.bodyScrollable) return false
		if (fromList) return canPullFromList(ctx) && scroll.canClose.value
		// #endif
		if (!fromHeader && contentCanClaim && !scroll.canClose.value) return false
		return ctx.mode !== 'sheet' || ctx.canDrag.value
	}

	const onTouchMove = (e : UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id == null) {
			return
		}
		if (!canContinue()) {
			onTouchCancel()
			return
		}
		const p = findTouch(e.changedTouches, id) ?? findTouch(e.touches, id)
		if (p == null) {
			return
		}
		const y = touchY(p)
		const dy = y - startY
		const dx = Math.abs(touchX(p) - startX)
		// #ifdef MP-WEIXIN
		if (fromList && ctx.mode === 'none') {
			// 上滚、横滑或离顶后，本次手势不再交还面板。
			if (!scroll.atTop.value || (Math.max(dx, Math.abs(dy)) > DRAG_SLOP && dy <= dx)) {
				onTouchCancel()
				return
			}
		}
		// 带动面板之前的移动也采样。
		sample(y, stampOf(e))
		// #endif
		if (ctx.mode === 'none') {
			if (!ctx.canDrag.value) {
				return
			}
			if (fromHeader) {
				// 头部：纵向位移超过起拖阈值就带动，位移从按下点起算
				if (Math.abs(dy) < CLAIM_SLOP) {
					return
				}
				claim(startY)
			} else {
				const horizontal = dx >= LOCK && dx >= Math.abs(dy)
				if (!scroll.atTop.value || dy <= -LOCK || (dx >= LOCK && dx >= dy)) {
					contentCanClaim = false
				}
				if (horizontal || dy >= LOCK) {
					contentLiftAllowed = false
				}
				const atLiftBoundary = contentLiftAllowed && bodyCanLift()
				if (atLiftBoundary && !contentCanLift) {
					// 同一次上滑滚到底时，从交接位置重新计算阻尼行程。
					contentLiftOrigin = y
				}
				contentCanLift = atLiftBoundary
				const liftDy = contentLiftOrigin - y
				if (contentCanLift && liftDy >= LOCK && -dy > dx) {
					claim(contentLiftOrigin - LOCK)
				} else if (contentCanClaim && scroll.canClose.value && dy >= LOCK && dy > dx) {
					claim(startY + LOCK)
				} else {
					return
				}
			}
		}
		e.preventDefault()
		movePanel(y, stampOf(e))
	}

	// #ifdef MP-WEIXIN
	// 内部守卫已在视图层确认起点和方向，只把接管后的移动交给面板。
	const onSheetDrag = (point : SheetDragPoint) => {
		if (!fromList || ctx.dragTouchId == null || point.id !== ctx.dragTouchId) return
		if (!canContinue()) {
			onTouchCancel()
			return
		}
		if (ctx.mode !== 'sheet') claim(startY + LOCK)
		movePanel(point.y, point.time > 0 ? point.time : Date.now())
	}
	// #endif

	const movePanel = (y : number, now : number) => {
		const top = 0
		const bottom = ctx.layout.yClosed()
		const raw = baseY + (y - startY)
		const limit = dragLiftLimit()
		ctx.liftOffset.value = Math.min(limit * 0.99, rubber(-raw, limit, LIFT_STIFFNESS))
		let panelY = raw < top ? top : raw
		if (raw > bottom) {
			// 露头停在关闭位继续向下拖：橡皮筋；其余形态停在关闭位
			panelY = ctx.form.value.peek ? bottom + rubber(raw - bottom, DOWN_RUBBER) : bottom
		}
		if (panelY !== 0 || ctx.sheetY !== 0) {
			ctx.motion.writeY(panelY)
		}
		sample(y, now)
	}

	const onTouchEnd = (e : UniTouchEvent) => {
		headerTouched = false
		handleTouched = false
		if (ctx.dragTouchId == null) {
			return
		}
		if (!touchHasEnded(e, ctx.dragTouchId)) return
		if (!canContinue()) {
			onTouchCancel()
			return
		}
		// #ifdef MP-WEIXIN
		const last = findTouch(e.changedTouches, ctx.dragTouchId)
		if (last != null) sample(touchY(last), stampOf(e), V_STALE)
		// #endif
		ctx.dragTouchId = null
		const wasSheet = ctx.mode === 'sheet'
		ctx.mode = 'none'
		const v = (stampOf(e) - trackT < V_STALE) ? carryMs : 0
		if (wasSheet && ctx.lift.value > 0) {
			const slope = rubberSlope(ctx.lift.value, ctx.liftLimit.value, LIFT_STIFFNESS)
			ctx.motion.setOpened(true)
			ctx.motion.slideTo(true, false, v * slope, true)
			return
		}
		// 没带动面板，或带动后位移仍在点击容差内且不算快甩：这次触摸是点击
		const still = !wasSheet || (Math.abs(ctx.panelH.value - ctx.sheetY - baseH) < TAP_SLOP && Math.abs(v) <= FLING_V)
		// 停在关闭位时点击把手展开（没有把手时点标题行）
		if (still && fromClosed && (fromHandle || (!ctx.showHandle.value && fromHeader))) {
			if (wasSheet) {
				ctx.motion.writeY(ctx.layout.yClosed())
				ctx.phase = 'closed'
			}
			ctx.motion.open()
			return
		}
		if (!wasSheet) {
			return
		}
		// 点击：回当前目标；拖动：按松手位置与速度选展开或收起，带速度松手由弹簧承接
		ctx.motion.setOpened(still ? ctx.opened.value : pickOpen(v))
		ctx.motion.slideTo(ctx.opened.value, false, still ? 0 : v, !still)
	}

	// 系统打断（来电等）：回到当前目标
	const onTouchCancel = (e ?: UniTouchEvent) => {
		headerTouched = false
		handleTouched = false
		if (ctx.dragTouchId == null) {
			return
		}
		if (e != null && e.changedTouches.length > 0 && findTouch(e.changedTouches, ctx.dragTouchId) == null) {
			return
		}
		ctx.dragTouchId = null
		if (ctx.mode === 'sheet') {
			ctx.mode = 'none'
			ctx.motion.slideTo(ctx.opened.value)
		}
		ctx.mode = 'none'
	}

	const scroll = provideSheetScroll(ctx.props, {
		lift: ctx.contentLift,
		cancel: () => { if (!fromHeader) onTouchCancel() },
		// #ifdef MP-WEIXIN
		canPull: () => canPullFromList(ctx),
		lock: LOCK,
		drag: onSheetDrag,
		// #endif
	})

	return {
		scroll,
		onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onHeaderTouchStart, onHandleTouchStart
	}
}
