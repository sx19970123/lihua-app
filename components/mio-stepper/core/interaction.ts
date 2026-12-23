import { onBeforeUnmount, ref, watch } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import { haptic } from '@/utils/mio/haptic'
import type { useStepperModel } from './model'
import type { StepperProps } from '../types'

const HOLD_MS = 350
const INTERVAL_MS = 150

/** 每组只跟踪一个按键。触摸和鼠标共用计时、边界和提交逻辑。 */
export function useStepperInteraction(props: StepperProps, model: ReturnType<typeof useStepperModel>) {
	const feedback = usePressFeedback()
	const active = ref<-1 | 0 | 1>(0)
	let initial = 0
	let repeated = false
	let timer: ReturnType<typeof setTimeout> | null = null
	let lastTouch = -Infinity
	let mouse = false
	let originX = 0
	let originY = 0
	// #ifdef WEB
	let mousePath: EventTarget[] = []
	// #endif

	/** 不在到达上限或下限后继续排队。 */
	function repeat() {
		timer = null
		const direction = active.value
		if (!direction) return
		// 父级拒绝上一档时停止连发，松手仍按已接受的最终值结算。
		if (repeated && model.requested.value !== model.value.value) return
		if (!repeated) initial = model.value.value
		repeated = true
		if (model.advance(direction) && model.allowed(direction)) timer = setTimeout(repeat, INTERVAL_MS)
	}

	/** 加减前先结束尚未失焦的编辑。 */
	function start(direction: -1 | 1) {
		model.finishEdit(true)
		if (!model.allowed(direction)) return false
		active.value = direction
		repeated = false
		timer = setTimeout(repeat, HOLD_MS)
		return true
	}

	/** 先撤掉在途手势，迟到的结束事件不能再执行一次。 */
	function clear() {
		if (timer != null) clearTimeout(timer)
		timer = null
		active.value = 0
		feedback.cancel()
		// #ifdef WEB
		if (mouse) {
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', cancel)
			window.removeEventListener('scroll', mouseScroll, { capture: true })
			mousePath = []
		}
		// #endif
		mouse = false
	}

	/** 松手只给短按补一步。长按已实时同步，结束时合并通知。 */
	function release() {
		const direction = active.value
		clear()
		if (!direction || model.locked.value) return
		if (!repeated) initial = model.value.value
		const tap = !repeated && model.advance(direction)
		model.commit(initial, changed => {
			if (tap && changed) haptic('light')
		})
	}

	/** 页面滚动或系统中断时保留已发出的步进，短按不再生效。 */
	function cancel() {
		const changed = active.value !== 0 && repeated
		clear()
		if (changed) model.commit(initial)
	}

	/** 首个触点确定本次方向。 */
	function touchStart(event: UniTouchEvent, direction: -1 | 1) {
		lastTouch = Date.now()
		if (active.value || event.touches.length > 1 || model.locked.value) return
		if (feedback.start(event) && !start(direction)) feedback.cancel()
	}

	/** 位移超过公共阈值就交回页面滚动。 */
	function touchMove(event: UniTouchEvent) {
		if (!active.value || mouse) return
		feedback.move(event)
		if (feedback.suppressed.value) cancel()
	}

	/** 其他手指的松开或取消不结束当前操作。 */
	function touchEnd(event: UniTouchEvent, cancelled: boolean) {
		lastTouch = Date.now()
		if (!active.value || mouse) return
		feedback.move(event)
		if (cancelled) feedback.cancelTouch(event)
		else feedback.end(event)
		if (feedback.pressed.value) return
		if (cancelled || feedback.suppressed.value) cancel()
		else release()
	}

	/** Web 跳过触摸合成的鼠标事件，拖出控件后也能收到松手。 */
	function mouseDown(event: MouseEvent, direction: -1 | 1) {
		// #ifdef WEB
		if (event.button !== 0 || active.value || Date.now() - lastTouch < 700 || !start(direction)) return
		mouse = true
		originX = event.clientX
		originY = event.clientY
		mousePath = event.composedPath?.() ?? []
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', cancel)
		window.addEventListener('scroll', mouseScroll, { capture: true })
		// #endif
	}

	// #ifdef WEB
	/** 捕获页面和按键所属容器的滚动，忽略无关区域的滚动。 */
	function mouseScroll(event: Event) {
		if (!mousePath.length || event.target == null || mousePath.includes(event.target)) cancel()
	}

	/** 主键按住时拖离起点，停止连按。 */
	function mouseMove(event: MouseEvent) {
		if (Math.abs(event.clientX - originX) > DRAG_SLOP || Math.abs(event.clientY - originY) > DRAG_SLOP) cancel()
	}

	/** 松开鼠标主键时核对最后一帧位置。 */
	function mouseUp(event: MouseEvent) {
		if (event.button !== 0) return
		mouseMove(event)
		if (mouse) release()
	}
	// #endif

	/** 布局、锁定状态和宿主值切换时取消旧手势及未确认的草稿。 */
	function reset() {
		clear()
		model.finishEdit(false)
		model.requested.value = model.value.value
		model.enteredZero.value = false
		model.stepped.value = false
	}

	watch([() => props.variant, () => props.variant === 'pill' && props.shape, () => props.size, model.locked], reset)
	watch([model.scale, () => props.modelValue], ([scale, incoming], [previous]) => {
		const next = scale.snap(incoming ?? model.value.value)
		if (previous === scale && next === model.requested.value) return
		reset()
		model.requested.value = next
	})
	onBeforeUnmount(clear)
	const isRepeating = () => active.value !== 0 && repeated
	return { active, isRepeating, touchStart, touchMove, touchEnd, mouseDown, reset }
}
