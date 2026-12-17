import { onBeforeUnmount, type ComputedRef } from 'vue'
import { findTouch, smoothDragVelocity, touchHasEnded } from '@/utils/mio/components/touch'
import { FLING_SPEED, type useSwitchMotion } from './switch-motion'
import type { SwitchProps } from '../types'
// #ifdef MP-WEIXIN
import { ref } from 'vue'
import type { FollowSample } from '@/shared/mio/motion/weixin-drag'
// #endif

/** 跟踪单个触点，判定方向后再接管滑钮。 */
export function useSwitchGesture(props: SwitchProps, motion: ReturnType<typeof useSwitchMotion>, busy: ComputedRef<boolean>,
	measure: () => void, endpoint: () => number, tick: () => boolean,
	requestChange: (target: number, velocity: number, impulse: number, feedback: boolean) => void) {
	const { progress, collision } = motion
	let pressStarted = 0
	let id: number | null = null
	let startX = 0, startY = 0, origin = 0
	let horizontal = false
	let dragProgress = 0
	let dragTravel = 1
	let edgeZone: number | null = null
	let lastFeedbackEdge: number | null = null
	let sampleX = 0, sampleTime = 0, velocity = 0
	let lastTouch = -Infinity
	// #ifdef MP-WEIXIN
	const viewRevision = ref(0)
	const viewHeld = ref(false)
	// #endif

	// 端点区取行程的 18%，最多 6px。离开时留一点余量，避免手指抖动连震。
	function edgeAt(position: number, previous: number | null) {
		const band = Math.min(0.18, 6 / dragTravel)
		const exit = band + Math.min(0.08, 2 / dragTravel)
		if (position <= (previous === 0 ? exit : band)) return 0
		if (1 - position <= (previous === 1 ? exit : band)) return 1
		return null
	}

	/** 在当前位置开始跟踪，拖动阈值以内保留轻点语义。 */
	function start(key: number, x: number, y: number) {
		if (id != null || props.disabled || props.readonly || busy.value) return
		measure()
		id = key
		startX = x
		sampleX = x
		pressStarted = Date.now()
		sampleTime = pressStarted
		velocity = 0
		startY = y
		origin = props.beforeChange ? endpoint() : progress.value
		dragProgress = origin
		lastFeedbackEdge = null
		horizontal = false
		motion.press()
	}
	/** 判定横纵方向后按实际行程换算位置。 */
	function move(x: number, y: number) {
		const dx = x - startX
		const dy = y - startY
		const now = Date.now()
		if (x !== sampleX && now > sampleTime) {
			const dt = now - sampleTime
			const speed = (x - sampleX) / dt
			velocity = dt >= 80 || speed * velocity <= 0 ? speed : smoothDragVelocity(velocity, speed, dt)
			sampleX = x
			sampleTime = now
		}
		if (!horizontal) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return
			if (Math.abs(dy) >= Math.abs(dx)) { clear(); motion.cancelPress(); return }
			horizontal = true
			dragTravel = motion.beginDrag()
			origin = props.beforeChange ? endpoint() : progress.value
			edgeZone = edgeAt(origin, null)
		}
		place(origin * dragTravel + dx)
	}
	/** 横向位移由当前手势提供，端点震动、牵引和碰撞共用同一判定。 */
	function place(raw: number) {
		dragProgress = Math.min(1, Math.max(0, raw / dragTravel))
		if (props.beforeChange) {
			// 等待确认的滑钮不跨端预览，只允许从当前端向外牵引。
			motion.pullEdge(endpoint() === 0 ? Math.min(0, raw) : Math.max(0, raw - dragTravel))
			return
		}
		if (collision.value != null && (dragProgress !== progress.value || (props.elastic && (raw < 0 || raw > dragTravel)))) {
			const offset = motion.resumeDrag()
			origin += offset
			raw += offset * dragTravel
			dragProgress = Math.min(1, Math.max(0, raw / dragTravel))
		}
		// 端点进度不再变化时，仍须逐帧更新牵引量。
		motion.pullEdge(raw - Math.max(0, Math.min(dragTravel, raw)))
		if (dragProgress === progress.value) return
		progress.value = dragProgress
		const edge = edgeAt(dragProgress, edgeZone)
		if (edge != null && edge !== edgeZone && tick()) lastFeedbackEdge = edge
		edgeZone = edge
		const towardWall = dragProgress === 1 ? velocity : -velocity
		if (!motion.pull.value && (dragProgress === 0 || dragProgress === 1) && towardWall > FLING_SPEED) motion.flingTo(dragProgress, towardWall)
	}
	/** 按松手位置提交一次，取消时吸附回已确认端。 */
	function end(cancel: boolean) {
		id = null
		// #ifdef MP-WEIXIN
		viewHeld.value = false
		// #endif
		if (horizontal) motion.restorePull()
		motion.release()
		const speed = horizontal && Date.now() - sampleTime < 80 ? velocity : 0
		let target = 1 - endpoint()
		if (horizontal) {
			const fling = dragProgress > 0 && dragProgress < 1 && Math.abs(speed) > FLING_SPEED
			target = fling ? Number(speed > 0) : Number(dragProgress >= 0.5)
		}
		if (cancel && !horizontal) motion.cancelPress()
		else if (cancel) motion.slideTo(endpoint())
		else {
			// 90ms 以内的轻点完整呈现拉伸，按住至 180ms 则只收回已有形变。
			const heldMs = Date.now() - pressStarted
			const impulse = horizontal ? 0 : Math.max(0, Math.min(1, (180 - heldMs) / 90))
			requestChange(target, speed, impulse, lastFeedbackEdge !== target)
		}
	}
	// #ifdef MP-WEIXIN
	/** 视图层只传递按下、跨档、触边和松手。松手仍由开关按实际位置和末速度决策。 */
	function receiveView(event: FollowSample) {
		if (event.phase === 'unavailable' || event.revision !== viewRevision.value) return
		if (event.phase === 'hold') {
			start(0, 0, 0)
			viewHeld.value = id != null
			return
		}
		if (id == null) return
		if (event.phase === 'yield' || event.phase === 'cancel') { end(true); return }
		if (!horizontal && event.phase === 'move') {
			horizontal = true
			dragTravel = motion.beginDrag()
			edgeZone = edgeAt(origin, null)
		}
		if (horizontal) {
			velocity = event.speed
			sampleTime = Date.now() - event.age
			place(event.raw)
		}
		if (event.phase === 'release') end(false)
	}
	// #endif
	/** 使用本次新增的触点开始交互。 */
	function touchStart(e: UniTouchEvent) {
		lastTouch = Date.now()
		const p = e.changedTouches[0]
		if (p) start(p.identifier, p.clientX, p.clientY)
	}
	/** 只接管当前手指的横拖。 */
	function touchMove(e: UniTouchEvent) {
		if (id == null) return
		const p = findTouch(e.changedTouches, id)
		if (p) {
			move(p.clientX, p.clientY)
			if (id != null && horizontal) e.preventDefault()
		}
	}
	/** 匹配本次手势的结束或取消事件。 */
	function touchEnd(e: UniTouchEvent, cancel: boolean) {
		lastTouch = Date.now()
		if (id == null || !touchHasEnded(e, id)) return
		const p = findTouch(e.changedTouches, id)
		if (p && !cancel) move(p.clientX, p.clientY)
		if (id != null) end(cancel)
	}
	// Web 鼠标拖出轨道后继续接收移动和松手。
	function mouseDown(e: MouseEvent) {
		// #ifdef WEB
		if (id != null || Date.now() - lastTouch < 700 || e.button !== 0) return
		start(0, e.clientX, e.clientY)
		if (id == null) return
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', mouseCancel)
		// #endif
	}
	// #ifdef WEB
	/** 接收轨道之外的鼠标移动。 */
	function mouseMove(e: MouseEvent) { if (id != null) move(e.clientX, e.clientY) }
	/** 补采最后的鼠标位置并提交。 */
	function mouseUp(e: MouseEvent) {
		mouseMove(e)
		if (id != null) end(false)
		removeMouse()
	}
	/** 窗口失焦时取消本轮交互。 */
	function mouseCancel() {
		if (id != null) end(true)
		removeMouse()
	}
	/** 移除仅在拖动期间使用的全局监听。 */
	function removeMouse() {
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', mouseCancel)
	}
	onBeforeUnmount(removeMouse)
	// #endif

	/** 父值、锁定状态或控件模式变化时放弃本次手势。 */
	function clear() {
		if (id != null && horizontal) motion.restorePull()
		id = null
		// #ifdef MP-WEIXIN
		viewRevision.value++
		viewHeld.value = false
		// #endif
		// #ifdef WEB
		removeMouse()
		// #endif
	}

	return { active: () => id != null, clear, touchStart, touchMove, touchEnd, mouseDown,
		// #ifdef MP-WEIXIN
		viewRevision, viewHeld, receiveView
		// #endif
	}
}
