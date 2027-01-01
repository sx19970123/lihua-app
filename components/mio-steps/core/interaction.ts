import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
// #ifdef WEB
import { usePointerPress } from '@/utils/mio/components/pointer-press'
// #endif
import type { StepsClickEvent, StepsSlotProps } from '../types'

type StepTarget = Pick<StepsClickEvent, 'index' | 'value'>

/** 节点和标题共用一组按压。松手时重新核对命中项，排除滚动和已失效的点击。 */
export function useStepClick(rows: ComputedRef<StepsSlotProps[]>, enabled: ComputedRef<boolean>,
	emit: (event: StepsClickEvent) => void) {
	const down = shallowRef<StepTarget | null>(null)
	/** 禁用、移除或重排后不将旧事件交给新的同位项。 */
	function allowed(target: StepTarget) {
		const row = rows.value[target.index]
		return enabled.value && row != null && !row.disabled && row.value === target.value
	}
	const blocked = computed(() => !enabled.value || (down.value != null && !allowed(down.value)))
	const press = usePressFeedback({ type: 'text', singleTouch: true, disabled: () => blocked.value })
	const mouse = ref(false)
	const pressed = computed(() => press.pressed.value || mouse.value ? down.value?.index : -1)

	/** 按下时保留原始值，禁止在锁定期间起手。 */
	function start(event: UniTouchEvent, { index, value }: StepTarget) {
		down.value = { index, value }
		if (!press.start(event)) press.suppressed.value = true
	}
	// #ifdef WEB
	const { pointerDown, pointerChange, cancelPointer } = usePointerPress(() => {
		press.suppressed.value = blocked.value
		mouse.value = !blocked.value
		return mouse.value
	}, cancelled => {
		mouse.value = false
		if (cancelled) press.suppressed.value = true
	})
	watch(blocked, value => { if (value) cancelPointer() })
	/** Web 鼠标按下时记录点击目标，触屏由 touchstart 接管。 */
	function pointer(event: PointerEvent, { index, value }: StepTarget) {
		if (event.pointerType === 'touch') return
		down.value = { index, value }
		pointerDown(event)
	}
	// #endif

	/** 父级确认 current 后才移动指示器。 */
	function select(target: StepTarget) {
		const origin = down.value
		down.value = null
		const suppressed = press.suppressed.value
		press.suppressed.value = false
		if (!allowed(target) || suppressed || (origin &&
			(origin.index !== target.index || origin.value !== target.value))) return
		const { index, value, item } = rows.value[target.index]
		emit({ index, value, item })
	}
	return { pressed, start, select, move: press.move, end: press.end, cancel: press.cancelTouch,
		// #ifdef WEB
		pointer, pointerChange,
		// #endif
	}
}
