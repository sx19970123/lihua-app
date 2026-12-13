import { createPreviewPan } from '@/components/shared/mio/preview-pan'
import { createPreviewSlide } from '@/components/shared/mio/popover-slide'
import type { PreviewSlide } from '@/components/shared/mio/popover-slide'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'

type Point = { screenX: number, screenY: number, clientX: number, clientY: number }
type Contact = { id: number | null, pointer: Pick<PreviewSlide, 'move' | 'finish' | 'cancel' | 'moved'> }

/** 原手指和再次按住副本共用阻尼与菜单接管逻辑，预览层只监听从卡片开始的操作。 */
export function createPreviewDrag(write: (x: number, y: number) => void, close: () => void,
	slide: () => PreviewSlide | undefined, interactive: () => boolean) {
	const pan = createPreviewPan(write)
	let contact: Contact | null = null
	let ignoreClickUntil = 0
	// #ifdef WEB
	let lastTouch = -Infinity
	// #endif

	/** 重新按住副本。手动打开且没有触发器的预览也可以自由拖动。 */
	function start(point: Point, id: number | null) {
		ignoreClickUntil = 0
		const session = slide()
		const screenX = point.screenX ?? point.clientX
		const screenY = point.screenY ?? point.clientY
		if (session != null) {
			contact = { id, pointer: session.restart(screenX, screenY) }
		} else {
			const pointer = createPreviewSlide(screenX, screenY)
			pointer.bindDrag(pan)
			contact = { id, pointer }
		}
	}

	/** 触摸和鼠标共用一次跟手与命中。 */
	function move(point: Point) {
		contact?.pointer.move(point)
	}

	/** 收尾时释放移出预览区域的鼠标监听。 */
	function end(cancelled = false) {
		// #ifdef WEB
		if (contact != null && contact.id == null) {
			window.removeEventListener('mousemove', move)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', cancel)
		}
		// #endif
		const pointer = contact?.pointer
		contact = null
		if (cancelled || pointer?.moved()) ignoreClickUntil = Date.now() + 400
		if (cancelled) pointer?.cancel()
		else pointer?.finish()
	}

	/** 多指或系统接管时松开预览，不触发点击。 */
	function cancel() {
		end(true)
	}

	/** 只允许一根手指重新拖动卡片。 */
	function onTouchStart(event: UniTouchEvent) {
		if (event.touches.length !== 1 || contact != null) {
			slide()?.cancelActive()
			cancel()
			return
		}
		// 展开期间仅延续原长按，收起期间禁止新的滑选。
		if (!interactive()) return
		const point = event.changedTouches[0] ?? event.touches[0]
		if (point != null) start(point, point.identifier)
	}

	/** 移出卡片后继续追踪初始触点。 */
	function onTouchMove(event: UniTouchEvent) {
		if (contact?.id == null) return
		const point = findTouch(event.touches, contact.id)
		if (event.touches.length !== 1 || point == null) cancel()
		else move(point)
	}

	/** 补采松手坐标，轻点时不启动回弹。 */
	function onTouchEnd(event: UniTouchEvent) {
		// #ifdef WEB
		lastTouch = Date.now()
		// #endif
		if (contact?.id == null || !touchHasEnded(event, contact.id)) return
		if (event.touches.length > 0) {
			cancel()
			return
		}
		const point = findTouch(event.changedTouches, contact.id)
		if (point != null) move(point)
		end()
	}

	/** Web 鼠标可移出卡片再松开，跳过触摸后的模拟鼠标事件。 */
	function onMouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (!interactive() || event.button !== 0 || contact != null || Date.now() - lastTouch < 700) return
		start(event, null)
		window.addEventListener('mousemove', move)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', cancel)
		// #endif
	}

	// #ifdef WEB
	/** 只用左键松开结束鼠标拖动。 */
	function mouseUp(event: MouseEvent) {
		if (event.button !== 0) return
		move(event)
		end()
	}
	// #endif

	/** 避免预览拖动结束后的合成点击收起弹层。 */
	function click() {
		const accepted = Date.now() >= ignoreClickUntil
		ignoreClickUntil = 0
		if (accepted) close()
		return accepted
	}

	/** 隐藏或卸载后，上一张卡片的回弹不能影响下一张。 */
	function reset() {
		cancel()
		pan.reset()
		ignoreClickUntil = 0
	}

	return { pan, click, onTouchStart, onTouchMove, onTouchEnd, onMouseDown, cancel, reset, moving: pan.moving }
}
