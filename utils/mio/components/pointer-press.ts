import { onBeforeUnmount } from 'vue'
import { DRAG_SLOP } from './touch'

/** Web 的鼠标和笔共用轻点容差。触屏走 touch，避免同一次按压触发两遍。 */
export function usePointerPress(start: () => boolean, finish: (cancelled: boolean) => void) {
	let pointer: number | null = null
	let x = 0
	let y = 0

	/** 只在按住期间监听失焦，移出和卸载同样释放。 */
	function release(cancelled: boolean) {
		if (pointer == null) return
		pointer = null
		window.removeEventListener('blur', cancelPointer)
		finish(cancelled)
	}

	function cancelPointer() {
		release(true)
	}

	function pointerDown(event: PointerEvent) {
		if (event.pointerType === 'touch' || event.button !== 0 || event.isPrimary === false) return false
		cancelPointer()
		if (!start()) return false
		pointer = event.pointerId
		x = event.clientX
		y = event.clientY
		window.addEventListener('blur', cancelPointer)
		return true
	}

	/** 松开时也核对位移，快速拖动可能没有中间事件。 */
	function pointerChange(event: PointerEvent) {
		if (event.pointerId !== pointer) return
		if (event.type === 'pointercancel' || event.type === 'pointerleave' ||
			Math.abs(event.clientX - x) > DRAG_SLOP || Math.abs(event.clientY - y) > DRAG_SLOP) cancelPointer()
		else if (event.type === 'pointerup') release(false)
	}

	onBeforeUnmount(cancelPointer)
	return { pointerDown, pointerChange, cancelPointer }
}
