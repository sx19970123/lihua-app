import type { TouchInput } from '../../gesture/contact'

/** 浏览器负责判定页面滚动。捕获主指针，滑出轨道后仍能收到松手或取消。 */
export function attachPointer(area: UniElement, horizontal: boolean | null, input: TouchInput) {
	const node = area as unknown as HTMLElement
	const win = node.ownerDocument?.defaultView
	if (!win || !('PointerEvent' in win) || !node.setPointerCapture) return null
	const previous = node.style.getPropertyValue('touch-action')
	const priority = node.style.getPropertyPriority('touch-action')
	const action = horizontal === null ? 'none' : horizontal ? 'pan-y pinch-zoom' : 'pan-x pinch-zoom'
	node.style.setProperty('touch-action', action)
	let id: number | null = null

	function release() {
		if (id === null) return
		const old = id
		id = null
		if (node.hasPointerCapture(old)) node.releasePointerCapture(old)
	}

	function down(event: PointerEvent) {
		if (id !== null || !event.isPrimary || event.button !== 0) return
		node.setPointerCapture(event.pointerId)
		id = event.pointerId
		input.down(id, event.clientX, event.clientY)
	}

	function move(event: PointerEvent) {
		if (event.pointerId === id && input.move(event.clientX, event.clientY) && event.cancelable) {
			event.preventDefault()
		}
	}

	function up(event: PointerEvent) {
		if (event.pointerId !== id) return
		release()
		input.up(event.clientX, event.clientY)
	}

	function cancel(event?: PointerEvent) {
		if (id === null || (event && event.pointerId !== id)) return
		release()
		input.cancel()
	}
	const blur = () => cancel()
	const hidden = () => { if (node.ownerDocument.hidden) cancel() }
	node.addEventListener('pointerdown', down)
	node.addEventListener('pointermove', move)
	node.addEventListener('pointerup', up)
	node.addEventListener('pointercancel', cancel)
	node.addEventListener('lostpointercapture', cancel)
	win.addEventListener('blur', blur)
	node.ownerDocument.addEventListener?.('visibilitychange', hidden)
	const dispose = () => {
		release()
		node.removeEventListener('pointerdown', down)
		node.removeEventListener('pointermove', move)
		node.removeEventListener('pointerup', up)
		node.removeEventListener('pointercancel', cancel)
		node.removeEventListener('lostpointercapture', cancel)
		win.removeEventListener('blur', blur)
		node.ownerDocument.removeEventListener?.('visibilitychange', hidden)
		if (node.style.getPropertyValue('touch-action') === action) node.style.setProperty('touch-action', previous, priority)
	}
	return { reset: release, dispose }
}
