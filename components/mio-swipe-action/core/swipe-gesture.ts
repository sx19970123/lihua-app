import { DRAG_SLOP, findTouch, smoothDragVelocity, touchHasEnded } from '@/utils/mio/components/touch'
import { rubber, rubberDistance } from '@/utils/mio/damping'
import { haptic } from '@/utils/mio/haptic'
import { closeOthers } from './mutex'
import { FULL_DISTANCE, FULL_RELEASE, SIDE_L, SIDE_R, fullButton, type Side } from './swipe-side'
import type { SwipeState } from '../swipe-context'
import type { SwipeMotion } from './swipe-motion'
import type { SwipeGear } from './swipe-gear'
import type { SwipeConfirm } from './swipe-confirm'

const STRETCH_LIMIT = 60
const STRETCH_FACTOR = 0.75

/** 每次手势只跟踪一个触点。方向判明后才接管动画，竖滑继续交给列表。 */
export function createSwipeGesture(state: SwipeState, motion: SwipeMotion, gear: SwipeGear, confirm: SwipeConfirm) {
	let startX = 0, startY = 0, base = 0
	let horizontal: boolean | null = null
	let from: Side | null = null
	const initialTotals = [0, 0]
	let previousDx = 0, previousX = 0, previousTime = 0, speed = 0
	let vibrated = false

	/** 列表纵滚和短按不打断正在回位的动画。 */
	function onTouchStart(event: UniTouchEvent) {
		if (event.touches.length > 1 || state.dragTouchId != null || !state.actionsReady ||
			state.disabled.value || state.hidden.value || gear.isLocked() || state.submitted.value ||
			!state.buttons.value.length || !closeOthers(state.page, gear.closeSelf)) return
		if (state.confirmation.value) {
			state.tapBlocked = true
			gear.closeSelf()
			return
		}
		const point = event.changedTouches[0] ?? event.touches[0]
		if (!point) return
		startX = point.screenX ?? point.clientX
		startY = point.screenY ?? point.clientY
		if (!Number.isFinite(startX) || !Number.isFinite(startY)) return
		state.dragTouchId = point.identifier
		state.tapBlocked = false
		horizontal = null
		vibrated = false
		speed = 0
		previousDx = 0
		previousTime = Date.now()
	}

	/** 横向拉伸只改变最外侧按钮，反向跨过中线时不能误触对侧全滑。 */
	function drag(dx: number) {
		// 同一位置的松手事件不能刷新末速度时间，也不用重复写入整行。
		if (dx === previousDx) return
		previousDx = dx
		const raw = base + dx
		const side = raw > 0 ? SIDE_L : SIDE_R
		const group = state.layout.value.sides[side]
		const distance = Math.abs(raw)
		const crossing = from != null && from !== side
		const action = crossing ? null : fullButton(group)
		const over = distance - group.total
		const outward = side === SIDE_L ? dx > 0 : dx < 0
		// 行宽缩小可以重排按钮，但不能让原本未越线的手指因松手抖动而提交。
		const travel = distance - Math.max(initialTotals[side], group.total)
		const armed = action && outward && travel >= (state.armed.value === action ? FULL_RELEASE : FULL_DISTANCE)
		state.armed.value = armed ? action : null
		let amount = distance
		if (group.total === 0) amount = 0
		else if (crossing) amount = state.essential.value ? 0 : rubber(distance, 32)
		else if (over > 0) {
			const free = action ? FULL_DISTANCE : 0
			const excess = Math.max(0, over - free)
			amount = group.total + Math.min(over, free) +
				(state.essential.value ? 0 : rubber(excess, STRETCH_LIMIT, STRETCH_FACTOR))
		}
		// 到达行宽上限后仍跟踪越线和末速度，画面只在位移变化时更新。
		const position = (side === SIDE_L ? 1 : -1) * Math.min(amount, state.width.value)
		if (position !== state.currentX) motion.draw(position, 0)
		const now = Date.now()
		if (now > previousTime) speed = smoothDragVelocity(speed, (state.currentX - previousX) / (now - previousTime), now - previousTime)
		previousTime = now
		previousX = state.currentX
		if (armed && !vibrated) {
			vibrated = true
			if (state.haptic.value) haptic('light')
		}
	}

	/** 回弹中接手时先还原手指行程，同一段越界位移只应用一次阻尼。 */
	function capture() {
		motion.stop()
		base = previousX = state.currentX
		const side = base > 0 ? SIDE_L : SIDE_R
		const sides = state.layout.value.sides
		initialTotals[SIDE_L] = sides[SIDE_L].total
		initialTotals[SIDE_R] = sides[SIDE_R].total
		const group = sides[side]
		// 展开初段仍属于目标侧，快速反向收起不能越过中线触发另一侧操作。
		from = group.total > 0 && Math.abs(base) >= group.total / 2 ? side : state.target
		const edge = group.total + (fullButton(group) ? FULL_DISTANCE : 0)
		const offset = Math.abs(base) - edge
		if (offset > 0 && offset < STRETCH_LIMIT) {
			base = Math.sign(base) * (edge + rubberDistance(offset, STRETCH_LIMIT, STRETCH_FACTOR))
		}
	}

	/** 先遵守本页互斥，再从屏幕上的当前位置接手。 */
	function onTouchMove(event: UniTouchEvent) {
		const id = state.dragTouchId
		if (id == null || horizontal === false || state.disabled.value || gear.isLocked()) return
		if (!state.actionsReady) return gear.reset()
		const touch = findTouch(event.changedTouches, id) ?? findTouch(event.touches, id)
		if (!touch) return
		const dx = (touch.screenX ?? touch.clientX) - startX
		const dy = (touch.screenY ?? touch.clientY) - startY
		if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
		if (horizontal == null) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= DRAG_SLOP) return
			state.tapBlocked = true
			horizontal = Math.abs(dx) > Math.abs(dy) && gear.claim()
			if (!horizontal) return
			capture()
		}
		event.preventDefault()
		drag(dx)
	}

	/** 松手补采末坐标。回拉、取消和跨侧均不能沿用前一帧的触发状态。 */
	function onTouchEnd(event: UniTouchEvent) {
		const id = state.dragTouchId
		if (id == null || !touchHasEnded(event, id)) return
		if (!state.actionsReady) return gear.reset()
		if (state.disabled.value || gear.isLocked()) return onTouchCancel()
		const point = findTouch(event.changedTouches, id)
		const end = point?.screenX ?? point?.clientX
		if (horizontal && end != null && Number.isFinite(end)) drag(end - startX)
		else state.armed.value = null
		state.dragTouchId = null
		if (!horizontal) return
		horizontal = null
		const x = state.currentX
		const side = x > 0 ? SIDE_L : SIDE_R
		const group = state.layout.value.sides[side]
		const item = state.armed.value
		const threshold = from == null ? DRAG_SLOP : group.total / 2
		if ((from == null || from === side) && Math.abs(x) > threshold && group.total > 0) {
			if (gear.openAt(side) && item && item === fullButton(group)) confirm.release(item)
			return
		}
		const inertial = Date.now() - previousTime < 80 && Math.abs(speed) > 0.3 && x * speed < 0
		gear.closeSelf(inertial ? speed * 1000 : 0)
	}

	/** 系统取消只恢复本次手势前的档位，不执行操作。 */
	function onTouchCancel(event?: UniTouchEvent) {
		const id = state.dragTouchId
		if (id == null || (event && !touchHasEnded(event, id))) return
		state.dragTouchId = null
		state.tapBlocked = true
		state.armed.value = null
		if (!horizontal) return
		horizontal = null
		if (gear.isLocked() || state.disabled.value) gear.reset()
		else if (state.target != null) gear.openAt(state.target)
		else gear.closeSelf()
	}

	return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel,
		get dragging() { return state.dragTouchId != null && horizontal === true } }
}
