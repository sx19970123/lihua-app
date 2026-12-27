import { computed, watch, type ComputedRef } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import type { ListFeedback } from '@/shared/mio/list-context'
// #ifdef WEB
import { DRAG_SLOP } from '@/utils/mio/components/touch'
// #endif
import type { MioListItemProps } from '../types'

/** 同一次触摸共用反馈工具的取消判定，避免松手后补发的点击穿过滚动或禁用。 */
export function useRowPress(props: MioListItemProps, hover: ComputedRef<boolean>, essential: ComputedRef<boolean>,
	overlay: ComputedRef<boolean>, background: () => string | undefined,
	feedback?: (phase: ListFeedback, stay: number, cancel: () => void) => void) {
	const press = usePressFeedback({
		type: 'row', waves: true, disabled: () => props.disabled === true,
		overlay: () => overlay.value, background,
		onFeedback: feedback && (phase => {
			feedback(phase === 'start' && !hover.value ? 'track' : phase,
				phase === 'end' && hover.value && press.hoverClass.value !== 'none' ? press.hoverStayTime : 0, reset)
		})
	})
	let locked = false
	// #ifdef WEB
	let pointer: number | null = null
	// #endif

	/** 复用或禁用前同时中断正在淡出的波纹。 */
	function reset() {
		// #ifdef WEB
		if (pointer != null) locked = true
		pointer = null
		// #endif
		press.cancel()
		// #ifdef APP-ANDROID
		press.clearWaves()
		// #endif
	}
	watch(() => props.disabled, value => {
		if (value) reset()
	}, { flush: 'sync' })
	watch([essential, hover], reset)

	/** 清掉旧行的反馈类，回收中途取消的点击仍须等下一次按下才可提交。 */
	function reuse() {
		reset()
		locked = locked || press.suppressed.value
		press.suppressed.value = false
	}

	/** 关闭反馈只影响绘制，禁用时开始的操作在松手前解锁也不能生效。 */
	function start(event: UniTouchEvent) {
		locked = props.disabled === true
		const accepted = press.start(event, !hover.value || essential.value ? false : undefined)
		return accepted && hover.value
	}

	/** 行操作在 click 阶段提交，触摸阶段只负责判断是否取消。 */
	function canClick() {
		return !props.disabled && !locked && !press.suppressed.value
	}

	// #ifdef WEB
	let x = 0
	let y = 0
	/** 鼠标和笔不会触发新的 touchstart，需要独立解除上次触摸的取消。 */
	function pointerDown(event: PointerEvent) {
		if (event.pointerType === 'touch' || event.button !== 0) return
		pointer = event.pointerId
		x = event.clientX
		y = event.clientY
		locked = props.disabled === true
		press.suppressed.value = false
		if (locked) return
		// 自绘层禁用了原生 hover-class，鼠标与笔也要显式驱动它。
		press.pressed.value = overlay.value
		feedback?.(hover.value ? 'start' : 'track', 0, reset)
	}

	/** 离开行或超出轻点范围后，折返也不激活。 */
	function pointerChange(event: PointerEvent) {
		if (pointer !== event.pointerId) return
		if (event.type === 'pointercancel' || event.type === 'pointerleave' ||
			Math.abs(event.clientX - x) > DRAG_SLOP || Math.abs(event.clientY - y) > DRAG_SLOP) {
			locked = true
			pointer = null
			press.pressed.value = false
			feedback?.('cancel', 0, reset)
		} else if (event.type === 'pointerup') {
			pointer = null
			press.pressed.value = false
			feedback?.('end', hover.value && !overlay.value ? press.hoverStayTime : 0, reset)
		}
	}
	// #endif

	return {
		...press, start, canClick, reset, reuse,
		hoverClass: computed(() => hover.value ? press.hoverClass.value : 'none'),
		pressedClass: computed(() => hover.value ? press.pressedClass.value : ''),
		// #ifdef WEB
		pointerDown, pointerChange
		// #endif
	}
}
