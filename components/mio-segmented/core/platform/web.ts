import { DRAG_SLOP } from '@/utils/mio/components/touch'
import type { SegmentedContext } from '../../segmented-context'

/** 鼠标主键与触摸共用命中、速度和吸附。仅在按住期间跟踪窗口外的松手与失焦。 */
export function createSegmentedPointer(ctx: SegmentedContext, start: (id: number, p: PointerEvent) => void,
	move: (p: PointerEvent) => void, end: (p: PointerEvent) => void) {
	let id: number | null = null
	let x = 0, y = 0

	/** 松手、取消和离页共用同一组监听清理。 */
	function reset() {
		if (id == null) return
		id = null
		window.removeEventListener('pointermove', track)
		window.removeEventListener('pointerup', track)
		window.removeEventListener('pointercancel', track)
		window.removeEventListener('blur', cancel)
	}

	/** 失去输入时只回位。 */
	function cancel() {
		ctx.gesture.onTouchCancel()
	}

	/** 超出轻点容差即撤销按压，拖动继续由主轴手势处理。 */
	function track(event: PointerEvent) {
		if (event.pointerId !== id) return
		if (event.type === 'pointercancel') return cancel()
		if (Math.max(Math.abs(event.clientX - x), Math.abs(event.clientY - y)) > DRAG_SLOP) {
			ctx.pressIdx.value = -1
			ctx.blockTap = true
		}
		if (event.type === 'pointerup') {
			reset()
			end(event)
		} else if (ctx.dragTouchId != null) move(event)
	}

	/** pointerType 排除触摸产生的兼容事件。 */
	function down(event: PointerEvent, i: number) {
		if (event.pointerType !== 'mouse' || event.button !== 0 || id != null) return
		if (ctx.hidden.value || ctx.config.disabled.value) return
		start(event.pointerId, event)
		x = event.clientX
		y = event.clientY
		id = event.pointerId
		if (i !== ctx.index.value && ctx.ready.value) ctx.tap.onItemTouchStart(i)
		window.addEventListener('pointermove', track)
		window.addEventListener('pointerup', track)
		window.addEventListener('pointercancel', track)
		window.addEventListener('blur', cancel)
	}

	return { down, reset }
}
