import { onBeforeUnmount, ref, type ComputedRef } from 'vue'
import { createAxisInput } from '@/shared/mio/motion/gesture/axis-input'
import { clock } from '@/shared/mio/motion/core/clock'
import type { FollowSample } from '@/shared/mio/motion/gesture/follow'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import { FLING_SPEED, type useSwitchMotion } from './switch-motion'
import type { ResolvedSwitchConfig } from './switch-config'
import type { SwitchProps } from '../types'

const VELOCITY_WINDOW_MS = 80

/** 跟踪单个触点，判定方向后再接管滑钮。 */
export function useSwitchGesture(props: SwitchProps, config: ResolvedSwitchConfig, motion: ReturnType<typeof useSwitchMotion>, busy: ComputedRef<boolean>,
	measure: () => void, endpoint: () => number, tick: () => boolean,
	requestChange: (target: number, velocity: number, impulse: number, feedback: boolean) => void) {
	const { progress, collision } = motion
	let pressStarted = 0
	let pressed = false
	let origin = 0
	let horizontal = false
	let dragProgress = 0
	let dragTravel = 1
	let edgeZone: number | null = null
	let lastFeedbackEdge: number | null = null
	let velocity = 0
	const viewRevision = ref(0)
	const viewDragging = ref(false)

	// 端点区取行程的 18%，最多 6px。离开时留一点余量，避免手指抖动连震。
	function edgeAt(position: number, previous: number | null) {
		const band = Math.min(0.18, 6 / dragTravel)
		const exit = band + Math.min(0.08, 2 / dragTravel)
		if (position <= (previous === 0 ? exit : band)) return 0
		if (1 - position <= (previous === 1 ? exit : band)) return 1
		return null
	}

	/** 在当前位置开始跟踪，拖动阈值以内保留轻点语义。 */
	function start() {
		if (pressed || config.locked.value || busy.value) return false
		measure()
		pressed = true
		pressStarted = clock.now()
		velocity = 0
		origin = props.beforeChange ? endpoint() : progress.value
		dragProgress = origin
		lastFeedbackEdge = null
		horizontal = false
		motion.press()
		return true
	}

	function begin() {
		horizontal = true
		dragTravel = motion.beginDrag()
		origin = props.beforeChange ? endpoint() : progress.value
		edgeZone = edgeAt(origin, null)
	}
	/** 横向位移由当前手势提供，端点震动、牵引和碰撞共用同一判定。 */
	function place(raw: number) {
		dragProgress = Math.min(1, Math.max(0, raw / dragTravel))
		if (props.beforeChange) {
			// 等待确认的滑钮不跨端预览，只允许从当前端向外牵引。
			motion.pullEdge(endpoint() === 0 ? Math.min(0, raw) : Math.max(0, raw - dragTravel))
			return
		}
		if (collision.value != null && (dragProgress !== progress.value || (config.elastic.value && (raw < 0 || raw > dragTravel)))) {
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
	function end(cancel: boolean, age = 0) {
		pressed = false
		viewDragging.value = false
		if (horizontal) motion.restorePull()
		motion.release()
		const speed = horizontal && age < VELOCITY_WINDOW_MS ? velocity : 0
		let target = 1 - endpoint()
		if (horizontal) {
			const fling = dragProgress > 0 && dragProgress < 1 && Math.abs(speed) > FLING_SPEED
			target = fling ? Number(speed > 0) : Number(dragProgress >= 0.5)
		}
		if (cancel && !horizontal) motion.cancelPress()
		else if (cancel) motion.slideTo(endpoint())
		else {
			// 90ms 以内的轻点完整呈现拉伸，按住至 180ms 则只收回已有形变。
			const heldMs = clock.now() - pressStarted
			const impulse = horizontal ? 0 : Math.max(0, Math.min(1, (180 - heldMs) / 90))
			requestChange(target, speed, impulse, lastFeedbackEdge !== target)
		}
	}
	/** 直写层负责连续平移和填充。跨档、触边与松手复用组件的选择和反馈规则。 */
	function receiveView(event: FollowSample) {
		if (event.phase === 'unavailable' || event.revision !== viewRevision.value) return
		if (event.phase === 'hold') {
			start()
			return
		}
		if (!pressed) return
		if (event.phase === 'yield' || event.phase === 'cancel') { end(true); return }
		if (!horizontal && event.phase === 'move') {
			viewDragging.value = true
			begin()
		}
		if (horizontal) {
			velocity = event.speed
			place(event.raw)
		}
		if (event.phase === 'release') end(false, event.age)
	}

	// 带内容或等待确认时要同时更新多处布局，使用 Motion 的模板输入。
	const input = createAxisInput({
		slop: DRAG_SLOP, windowMs: VELOCITY_WINDOW_MS, start,
		sample(frame) {
			if (!pressed) return false
			if (frame.along) {
				if (!horizontal) begin()
				velocity = frame.speed
				place(origin * dragTravel + frame.delta)
			}
			if (frame.released) end(false, frame.age)
			return horizontal
		},
		cancel() { if (pressed) end(true) }
	})

	/** 父值、锁定状态或控件模式变化时放弃本次手势。 */
	function clear() {
		if (pressed && horizontal) motion.restorePull()
		input.reset()
		pressed = false
		viewRevision.value++
		viewDragging.value = false
	}
	onBeforeUnmount(input.reset)
	return { active: () => pressed, clear, viewRevision, viewDragging, receiveView,
		touchStart: input.touchStart, touchMove: input.touchMove, touchEnd: input.touchEnd, mouseDown: input.mouseDown }
}
