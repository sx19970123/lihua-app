import { computed, ref, watch, type Ref } from 'vue'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
// #ifdef WEB
import { DRAG_SLOP } from '@/utils/mio/components/touch'
// #endif
import type { MioTagProps } from '../types'

type Flag = Readonly<Ref<boolean>>

/** 管理标签两个触区的按压和取消，选择与关闭由入口根据有效点击提交。 */
export function useTagPress(props: Readonly<MioTagProps>, blocked: Flag, glassInteractive: Flag, background: () => string | undefined) {
	// 主体和关闭按钮共用一个触点，滑动、第二触点和中途锁定都撤销本次反馈。
	const closing = ref(false)
	const pressBlocked = computed(() => blocked.value || !(closing.value ? props.closable : props.checkable))
	const { pressed: touching, suppressed, start, move: movePress, end: endPress, cancelTouch, rippleEl } = usePressFeedback({
		type: 'surface', background,
		disabled: () => pressBlocked.value
	})
	const mouse = ref(false)
	// #ifdef WEB
	let mouseX = 0
	let mouseY = 0
	// #endif
	const pressed = computed(() => touching.value || mouse.value)
	const bodyDown = computed(() => pressed.value && !closing.value && !glassInteractive.value)
	const closeDown = computed(() => pressed.value && closing.value && !glassInteractive.value)

	/** 只接收真实鼠标主键，避免触摸结束后合成的鼠标事件重复播放。 */
	function mousePress(event: PointerEvent, close: boolean) {
		// #ifdef WEB
		if (event.pointerType !== 'mouse' || event.button !== 0 || touching.value) return
		closing.value = close
		suppressed.value = pressBlocked.value
		mouseX = event.clientX
		mouseY = event.clientY
		mouse.value = !suppressed.value
		// #endif
	}

	// #ifdef WEB
	/** 锁定、失焦或系统取消都作废本次点击，重新按下时再恢复。 */
	function cancelMouse() {
		if (!mouse.value) return
		suppressed.value = true
		mouse.value = false
	}

	// 仅按住期间监听窗口，指针移出或窗口失焦也能回位。
	watch(mouse, (down, _, cleanup) => {
		if (!down) return
		// 越过触摸容差后即使移回原位也不提交，松手时再核对一次位置。
		const track = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') return
			if (Math.abs(event.clientX - mouseX) > DRAG_SLOP || Math.abs(event.clientY - mouseY) > DRAG_SLOP) cancelMouse()
			else if (event.type === 'pointerup') mouse.value = false
		}
		window.addEventListener('pointermove', track)
		window.addEventListener('pointerup', track)
		window.addEventListener('pointercancel', cancelMouse)
		window.addEventListener('blur', cancelMouse)
		cleanup(() => {
			window.removeEventListener('pointermove', track)
			window.removeEventListener('pointerup', track)
			window.removeEventListener('pointercancel', cancelMouse)
			window.removeEventListener('blur', cancelMouse)
		})
	})
	watch(pressBlocked, lock => {
		if (lock) cancelMouse()
	})
	// #endif

	/** 锁定期间开始的触摸，即使松开前解锁也不能触发点击。 */
	function startPress(event: UniTouchEvent, close = false) {
		closing.value = close
		if (!start(event, close ? false : undefined)) suppressed.value = true
	}

	/** 独立关闭区只反馈图标。 */
	function startClose(event: UniTouchEvent) {
		startPress(event, true)
	}

	return { bodyDown, closeDown, suppressed, startPress, startClose, movePress, endPress, cancelTouch, mousePress, rippleEl }
}
