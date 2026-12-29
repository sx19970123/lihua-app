import { computed, watch, type Ref } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
// #ifdef WEB
import { usePointerPress } from '@/utils/mio/components/pointer-press'
// #endif

interface CardPressOptions {
	active: boolean
	interactive: boolean
	hover: boolean
	disabled: boolean
	essential: boolean
}

/** 整卡负责轻点与拖动的区分，插槽内的独立操作在触区边界拦截。 */
export function useCardPress(props: CardPressOptions, hidden: Readonly<Ref<boolean>>,
	background: () => string | undefined, prepare?: () => void) {
	const blocked = computed(() => props.disabled || hidden.value)
	const interactive = computed(() => props.active && props.interactive && !props.essential && !props.disabled)
	const feedback = computed(() => props.hover && !interactive.value && !props.disabled)
	const press = usePressFeedback({ type: 'block', background })
	const pressedClass = computed(() => feedback.value ? press.pressedClass.value : '')

	/** 关闭反馈仍需识别滑动，避免触摸结束后合成的点击误触整卡。 */
	function start(event: UniTouchEvent) {
		if (blocked.value) {
			press.suppressed.value = true
			return false
		}
		if (feedback.value) prepare?.()
		const accepted = press.start(event, !feedback.value || props.essential ? false : undefined)
		return accepted && feedback.value
	}

	// #ifdef WEB
	const { pointerDown, pointerChange, cancelPointer } = usePointerPress(() => {
		press.suppressed.value = blocked.value
		if (blocked.value) return false
		press.pressed.value = feedback.value
		return true
	}, cancelled => {
		if (cancelled) press.suppressed.value = true
		press.pressed.value = false
	})
	// #endif

	/** 变更触区状态时同时结束底色和原生波纹。 */
	function cancel() {
		// #ifdef WEB
		cancelPointer()
		// #endif
		press.cancel()
	}
	watch([blocked, feedback, interactive, () => props.active, () => props.essential], cancel, { flush: 'sync' })

	/** 拖动后忽略本次手势的点击，保留独立的无指针激活。 */
	function canClick(event?: UniPointerEvent) {
		if (blocked.value) return false
		if (!press.suppressed.value) return true
		// #ifdef WEB
		const pointerEvent = event as PointerEvent | undefined
		return pointerEvent?.pointerType === '' || (pointerEvent?.pointerType == null && pointerEvent?.detail === 0)
		// #endif
		// #ifndef WEB
		return false
		// #endif
	}

	return {
		interactive, feedback, pressedClass, start, move: press.move, end: press.end,
		cancelTouch: press.cancelTouch, rippleEl: press.rippleEl, canClick,
		// #ifdef WEB
		pointerDown, pointerChange
		// #endif
	}
}
