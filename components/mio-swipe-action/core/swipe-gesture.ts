// 侧滑·手势：触点跟踪、方向判定、跨域阻尼与松手选档
import { DRAG_SLOP, findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { SIDE_L, SIDE_R } from './swipe-platform'
import { closeOthers, markOpen } from './mutex'
import type { SwipeContext } from '../swipe-context'

export type SwipeGesture = {
	// 彩带 touchstart（模板绑定）：确认态下点中确认条时拦冒泡并置命中标记
	onBtnTouchStart : (e : UniTouchEvent, sideId : number, index : number) => void
	// 根节点按下 / 移动（模板绑定）
	onTouchStart : (e : UniTouchEvent) => void
	onTouchMove : (e : UniTouchEvent) => void
	onTouchEnd : (e : UniTouchEvent) => void
	onTouchCancel : (e ?: UniTouchEvent) => void
}

// 跟踪单个触点并在横滑接管后更新位移。
export const createSwipeGesture = (ctx : SwipeContext) : SwipeGesture => {
	// 节流：上次驱动时间戳（16ms≈一帧，同帧多次 move 只驱动末次）
	let lastDriveT = 0
	let startX = 0
	let startY = 0
	let baseX = 0
	let horizontal : boolean | null = null
	// 末速度追踪（EMA 平滑；松手前停顿>80ms 视为停住，速度作废）
	let velMs = 0
	let trackX = 0
	let trackT = 0

	// 彩带 touchstart：确认态下延长彩带（被点者）拦冒泡——点它=确认执行，不能被根级「触摸即退出确认」吞掉；
	// MP 上另置命中标记让根级让行（适配器兜底）
	const onBtnTouchStart = (e : UniTouchEvent, sideId : number, index : number) => {
		if (ctx.confirming.value && ctx.confirmSide.value === sideId && ctx.confirmIndex.value === index) {
			e.stopPropagation()
			ctx.platform.markConfirmBarHit()
		}
	}

	const onTouchStart = (e : UniTouchEvent) => {
		// 点中确认条的那次触摸不归根级（MP 兜底标记，见 onBtnTouchStart）
		if (ctx.platform.takeConfirmBarHit()) {
			return
		}
		// 其他行上的第二指不能收起首指正在操作的行。
		if (e.touches.length > 1 || ctx.dragTouchId != null || !ctx.actionsReady || ctx.props.actions.length === 0 ||
			ctx.props.disabled === true || ctx.gear.isLocked() || !closeOthers(ctx.page, ctx.gear.closeSelf)) return
		ctx.dragCancelled = false
		ctx.crossDamp = -1
		lastDriveT = 0
		if (ctx.confirming.value) {
			// 确认态触摸=直接关闭（微信式）：与互斥收起同款全收——彩带静态复位+行收起一段完成
			ctx.gear.closeSelf()
			return
		}
		const t = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0]
		if (t == null) {
			return
		}
		ctx.dragTouchId = t.identifier
		startX = t.screenX ?? t.clientX
		startY = t.screenY ?? t.clientY
		baseX = ctx.currentX
		velMs = 0
		trackX = baseX
		trackT = Date.now()
		horizontal = null
	}

	const onTouchMove = (e : UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id == null || ctx.dragCancelled || ctx.props.disabled === true || ctx.gear.isLocked()) {
			return
		}
		const p = findTouch(e.changedTouches, id) ?? findTouch(e.touches, id)
		if (p == null) {
			return
		}
		const dx = (p.screenX ?? p.clientX) - startX
		const dy = (p.screenY ?? p.clientY) - startY
		if (horizontal == null) {
			// 方向只判一次，纵向起手始终留给列表。
			if (Math.abs(dx) > DRAG_SLOP || Math.abs(dy) > DRAG_SLOP) {
				horizontal = Math.abs(dx) > Math.abs(dy) && markOpen(ctx.page, ctx.gear.closeSelf, ctx.gear.isLocked)
				if (horizontal) {
					// 确认横滑后从当前画面接管，纯点按和纵滚不打断补间。
					ctx.motion.cancelSpringTween()
					ctx.gear.cancelInertia()
					ctx.confirm.cancelConfirmTween()
					baseX = ctx.currentX
					trackX = baseX
					// 清确认文案驻留（滑出收起后文字保持确认态，按钮复见前还原）
					ctx.confirmIndex.value = -1
					// 起拖域门禁：开态域起拖不接盘对侧——对侧域整段阻尼
					const from = startDomain()
					ctx.crossDamp = from < 0 ? -1 : (from === SIDE_R ? SIDE_L : SIDE_R)
				}
			}
		}
		if (horizontal !== true) {
			return
		}
		e.preventDefault()
		// 节流：一帧内只驱动一次
		const throttleNow = Date.now()
		if (lastDriveT !== 0 && throttleNow - lastDriveT < 16) {
			return
		}
		lastDriveT = throttleNow
		driveDrag(dx)
	}

	// 首次判定横滑和松手都需要消费当次坐标。
	const driveDrag = (dx: number) => {
		// 双向界：两域各放宽 6 倍（橡皮筋自收敛，手指无硬墙）
		ctx.currentX = ctx.motion.clamp(baseX + dx, -ctx.sides[SIDE_R].g.total * 6, ctx.sides[SIDE_L].g.total * 6)
		ctx.motion.drive(ctx.currentX)
		const now = Date.now()
		const mdt = now - trackT
		if (mdt > 0) {
			velMs = velMs * 0.7 + ((ctx.currentX - trackX) / mdt) * 0.3
		}
		trackX = ctx.currentX
		trackT = now
	}

	// 起拖域：baseX 落在哪一侧的开态域（过该侧组宽之半）；-1=收起域（total>0 守卫单侧行）
	const startDomain = () : number => {
		if (ctx.sides[SIDE_R].g.total > 0 && baseX <= -ctx.sides[SIDE_R].g.total / 2) {
			return SIDE_R
		}
		if (ctx.sides[SIDE_L].g.total > 0 && baseX >= ctx.sides[SIDE_L].g.total / 2) {
			return SIDE_L
		}
		return -1
	}

	const onTouchEnd = (e : UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id != null && !touchHasEnded(e, id)) return
		ctx.platform.clearConfirmBarHit()
		if (id == null) return
		const end = findTouch(e.changedTouches, id)
		const endX = end?.screenX ?? end?.clientX
		if (horizontal === true && !ctx.dragCancelled && !ctx.props.disabled && !ctx.gear.isLocked() &&
			endX != null && Number.isFinite(endX) && baseX + endX - startX !== ctx.currentX) {
			driveDrag(endX - startX)
		}
		ctx.dragTouchId = null
		// 跨域受阻位：压进对侧的有效位移（须在清标记前折算），0=不在受阻位
		let crossX = 0
		if ((ctx.crossDamp === SIDE_L && ctx.currentX > 0) || (ctx.crossDamp === SIDE_R && ctx.currentX < 0)) {
			crossX = ctx.motion.effOf(ctx.currentX)
		}
		ctx.crossDamp = -1
		// 被互斥打断的轮次：静默终结（不复位 horizontal 之外的任何手势态）
		if (ctx.dragCancelled || ctx.props.disabled === true || ctx.gear.isLocked()) {
			ctx.dragCancelled = false
			horizontal = null
			return
		}
		const dragged = horizontal === true
		horizontal = null
		if (!dragged) return
		// 起拖域：开态域起拖只可回开本侧或收起（压向对侧的位移整段受阻尼）
		const from = startDomain()
		const fromL = from === SIDE_L
		const fromR = from === SIDE_R
		// 跨域受阻松手：自受阻位复原到收起
		if (crossX !== 0) {
			ctx.currentX = crossX
			ctx.gear.closeSelf()
			return
		}
		if (ctx.sides[SIDE_L].isSpringDirty() || ctx.sides[SIDE_R].isSpringDirty()) {
			// 弹簧回位：四元素同帧补间。
			ctx.motion.springReturn()
			return
		}
		// 分侧分向阈值：收起域起拖 5px 轻扫即开（灵敏）；开态域起拖回拖过半保持本侧开
		if (-ctx.currentX > (fromR ? ctx.sides[SIDE_R].g.total / 2 : DRAG_SLOP)) {
			ctx.gear.openAt(ctx.sides[SIDE_R])
		} else if (ctx.currentX > (fromL ? ctx.sides[SIDE_L].g.total / 2 : DRAG_SLOP)) {
			ctx.gear.openAt(ctx.sides[SIDE_L])
		} else {
			// 收起档：EMA 末速承接（松手前停顿则作废）
			const velocity = (Date.now() - trackT < 80) ? velMs : 0
			if (Math.abs(velocity) > 0.3) {
				ctx.gear.closeWithInertia(velocity)
			} else {
				ctx.gear.closeSelf()
			}
		}
	}
	const onTouchCancel = (e ?: UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (e != null && id != null && e.changedTouches.length > 0 && findTouch(e.changedTouches, id) == null) return
		ctx.platform.clearConfirmBarHit()
		if (id == null) return
		ctx.dragTouchId = null
		const dragged = horizontal === true
		horizontal = null
		if (ctx.dragCancelled || (!dragged && !ctx.props.disabled)) {
			ctx.dragCancelled = false
			return
		}
		const from = startDomain()
		if (from >= 0 && ctx.props.disabled !== true && !ctx.gear.isLocked()) {
			ctx.gear.openAt(ctx.sides[from], false)
		} else if (ctx.gear.isLocked()) {
			ctx.crossDamp = -1
			ctx.gear.restorePosition(true)
		} else {
			ctx.gear.closeSelf(false)
		}
	}

	return { onBtnTouchStart, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel }
}
