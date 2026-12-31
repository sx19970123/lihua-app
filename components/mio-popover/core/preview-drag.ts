import { createPreviewPan } from '@/shared/mio/popover/preview-pan'
import { createPreviewSlide } from '@/shared/mio/popover/slide'
import type { PreviewSlide } from '@/shared/mio/popover/slide'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
// #ifdef WEB
import { createPopoverMouse } from '@/shared/mio/popover/mouse'
// #endif

type Point = { screenX: number, screenY: number, clientX: number, clientY: number }
type Contact = { id: number | null, pointer: Pick<PreviewSlide, 'move' | 'finish' | 'cancel' | 'moved'> }

/** 原手指和再次按住副本共用阻尼与菜单接管逻辑，预览层只监听从卡片开始的操作。 */
export function createPreviewDrag(write: (x: number, y: number) => void, slide: () => PreviewSlide | undefined,
	interactive: () => boolean, instant: () => boolean) {
	const pan = createPreviewPan(write, instant)
	let contact: Contact | null = null
	let ignoreClickUntil = 0
	// #ifdef WEB
	const mouse = createPopoverMouse()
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

	/** 结束前补采末点，多指或系统打断时不提交选择。 */
	function end(point: Point | null, cancelled = false) {
		// #ifdef WEB
		mouse.stop()
		// #endif
		if (point != null) move(point)
		const pointer = contact?.pointer
		contact = null
		if (cancelled || pointer?.moved()) ignoreClickUntil = Date.now() + 400
		if (cancelled) pointer?.cancel()
		else pointer?.finish()
	}

	/** 多指或系统接管时松开预览，不触发点击。 */
	function cancel() {
		end(null, true)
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
		mouse.touchEnd()
		// #endif
		if (contact?.id == null || !touchHasEnded(event, contact.id)) return
		if (event.touches.length > 0) {
			cancel()
			return
		}
		end(findTouch(event.changedTouches, contact.id))
	}

	/** Web 鼠标可移出卡片再松开，跳过触摸后的模拟鼠标事件。 */
	function onMouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (!interactive() || contact != null || !mouse.accepts(event)) return
		start(event, null)
		mouse.track(move, end, cancel)
		// #endif
	}

	/** 避免预览拖动结束后的合成点击收起弹层。 */
	function click() {
		const accepted = Date.now() >= ignoreClickUntil
		ignoreClickUntil = 0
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
