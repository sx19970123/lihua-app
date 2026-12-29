import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { DRAG_SLOP } from '@/utils/mio/components/touch'

let labelId = 0

/** 鼠标和键盘共用按钮的按压状态，原生表单由 uni-button 处理。 */
export function useWebButton(blocked: Readonly<Ref<boolean>>, suppressed: Ref<boolean>) {
	const contentId = 'mio-button-label-' + ++labelId
	const spaceDown = ref(false)
	let pointer: number | null = null
	let x = 0
	let y = 0

	/** 释放窗口监听，避免切换标签页时遗留按下状态。 */
	function release() {
		if (pointer == null && !spaceDown.value) return
		pointer = null
		spaceDown.value = false
		window.removeEventListener('blur', cancel)
	}

	/** 锁定、移出或失焦后，即使回到原位也不执行操作。 */
	function cancel() {
		if (pointer != null) suppressed.value = true
		release()
	}

	/** 触屏统一走 touch 事件，跳过触摸后合成的鼠标事件。 */
	function pointerDown(event: PointerEvent) {
		if (event.pointerType === 'touch' || event.button !== 0) return
		suppressed.value = blocked.value
		if (blocked.value) return
		pointer = event.pointerId
		x = event.clientX
		y = event.clientY
		window.addEventListener('blur', cancel)
	}

	/** 在移动和抬起时都核对位移，避免遗漏快速拖动。 */
	function trackPointer(event: PointerEvent) {
		if (pointer !== event.pointerId) return
		if (event.type === 'pointercancel' || event.type === 'pointerleave'
			|| Math.abs(event.clientX - x) > DRAG_SLOP || Math.abs(event.clientY - y) > DRAG_SLOP) cancel()
		else if (event.type === 'pointerup') release()
	}

	/** 键盘和读屏激活没有物理指针，不受上一次鼠标拖动影响。 */
	function canClick(event: PointerEvent) {
		return !suppressed.value || event.pointerType === '' || (event.pointerType == null && event.detail === 0)
	}

	/** Enter 按下、空格松开时各激活一次，统一交给原按钮处理表单和点击。 */
	function key(event: KeyboardEvent) {
		if (event.isComposing || (event.key !== 'Enter' && event.key !== ' ')) return
		// Web Vapor 的 button 会先消费按键并派发点击。仅在宿主未处理时补发。
		if (event.defaultPrevented) {
			if (event.key === ' ' && event.type === 'keyup' && spaceDown.value) release()
			return
		}
		event.preventDefault()
		if (event.repeat || blocked.value) return
		const down = event.type === 'keydown'
		if (event.key === ' ') {
			if (down) {
				spaceDown.value = true
				window.addEventListener('blur', cancel)
				return
			}
			if (!spaceDown.value) return
			release()
		} else if (!down) return
		suppressed.value = false
		const button = event.currentTarget as HTMLElement
		button.click()
	}

	watch(blocked, value => { if (value) cancel() })
	onBeforeUnmount(release)
	return { contentId, spaceDown, pointerDown, trackPointer, canClick, key, cancel }
}
