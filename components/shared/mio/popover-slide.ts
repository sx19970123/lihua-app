import { watch } from 'vue'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import type { ElementBox as Bounds } from '@/utils/mio/components/measure'
import { PREVIEW_SLOP } from './preview-pan'
import type { PreviewPan } from './preview-pan'
import type { Selection, SlideTarget } from './popover-menu'

type Point = { clientX: number, clientY: number, screenX: number, screenY: number }

/** 插槽补测可能落在开场动画中。用同一帧的外壳和列表还原原尺寸，保留菜单周围的留白。 */
async function readRelativeBounds(element: UniElement | null, frame: UniElement, panel: Bounds) {
	const [list, shell] = await Promise.all([readElementRect(element), readElementRect(frame)])
	if (!validBox(list) || !validBox(shell)) return null
	const sx = panel.width / shell.width
	const sy = panel.height / shell.height
	return {
		left: panel.left + (list.left - shell.left) * sx, top: panel.top + (list.top - shell.top) * sy,
		width: list.width * sx, height: list.height * sy
	}
}

/** 矩形右边和底边不算在内，与菜单行的命中规则一致。 */
function contains(box: Bounds, x: number, y: number) {
	return x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height
}

/** 沿触点的移动方向延伸，判断会不会经过菜单的横边或竖边。使用落定位置，避免开场缩放改变判断。 */
function headingToMenu(box: Bounds, x: number, y: number, dx: number, dy: number) {
	if (contains(box, x, y)) return true
	const right = box.left + box.width
	const bottom = box.top + box.height
	if (dy !== 0) {
		const time = ((dy > 0 ? box.top : bottom) - y) / dy
		const hitX = x + time * dx
		if (time >= 0 && hitX >= box.left && hitX < right) return true
	}
	if (dx !== 0) {
		const time = ((dx > 0 ? box.left : right) - x) / dx
		const hitY = y + time * dy
		if (time >= 0 && hitY >= box.top && hitY < bottom) return true
	}
	return false
}

/** 一次预览共用菜单位置和动画坐标。长按和再次按住副本各自持有独立触点。 */
export function createPreviewSlide(startX: number, startY: number) {
	let pan: PreviewPan | null = null
	let target: SlideTarget | null = null
	let bounds: Bounds | null = null
	let measuredLayout: object | null = null
	let panel: Bounds | null = null
	let pendingMenu = false
	let multiple = false
	let scrollable = false
	let active: ReturnType<typeof press> | null = null
	let abortRead: (() => void) | null = null
	let originX = 0
	let offsetY = 0
	let scale = 0

	/** 同一触点可以反复进出菜单。只有最初的长按需要防止手抖误选。 */
	function press(fromX: number, fromY: number) {
		let stopLayout: (() => void) | null = null
		let selection: Selection | null = null
		let mode: 'initial' | 'approach' | 'menu' | 'resumed' = 'initial'
		let moved = false
		let ended = false
		let dx = 0
		let dy = 0
		let x = 0
		let y = 0

		/** 收起或改变选项前先释放监听，避免再读取已卸载的插槽。 */
		function stop(commit: boolean) {
			if (ended) return
			ended = true
			active = null
			stopLayout?.()
			stopLayout = null
			abortRead?.()
			abortRead = null
			pan?.release()
			if (commit && mode === 'menu') selection?.finish()
			else selection?.cancel()
			selection = null
		}

		/** 选项布局变化时，旧矩形不能用于本次松手。 */
		function watchMenu() {
			if (target == null || multiple || scrollable || ended) return
			// 两次按压之间没有常驻监听，再次按下时检查缓存是否还能复用。
			if (target.layout.value !== measuredLayout) bounds = null
			stopLayout = watch(target.layout, () => {
				bounds = null
				stop(false)
			}, { flush: 'sync' })
		}

		/** 放下已经走过的距离，下一段拖动从当前触点开始。 */
		function rebase() {
			fromX += dx
			fromY += dy
			dx = 0
			dy = 0
		}

		/** 屏底菜单可能主动抬到长按点下方，此时仍允许横拖。 */
		function horizontalAtStart(box: Bounds) {
			return mode === 'initial' && Math.abs(dy) <= PREVIEW_SLOP && contains(box, x - dx, y - dy)
		}

		/** 先扣掉整组位移，再反算菜单自身的展开变换。无需逐帧量测。 */
		function update() {
			if (!moved || ended || scale <= 0 || pan == null || panel == null || target == null || multiple) return
			const mx = originX + (x - pan.x() - originX) / scale
			const my = panel.top + (y - pan.y() - panel.top - offsetY) / scale
			if (!contains(panel, mx, my)) {
				if (mode === 'menu') {
					// 出界点是下一段拖动的原点，不带入滑选前和菜单内的位移。
					mode = 'resumed'
					rebase()
					selection?.leave()
				}
				return
			}
			if (mode !== 'menu') {
				if (horizontalAtStart(panel)) return
				mode = 'menu'
				pan.release()
			}
			// 进入外壳留白或长菜单也要回位，只有短菜单的实际列表能滑选。
			if (scrollable || bounds == null) return
			if (selection == null) selection = target.begin(bounds)
			selection.move(mx, my)
		}

		/** 量测期间已经移动的手指，在浮层就绪后按最后位置补画。 */
		function follow() {
			if (!moved || ended) return
			update()
			if (mode === 'menu' || pan == null) return
			// 已从菜单滑出后，所有方向都立即跟手，直到再次命中菜单。
			if (mode === 'resumed') {
				pan.move(dx, dy, 0)
				return
			}
			// 靠近菜单时只更新触点。积累足够距离再判断转向，过滤逐帧的横向抖动。
			if (mode === 'approach' && Math.hypot(dx, dy) <= PREVIEW_SLOP) return
			if (panel != null && target != null && !multiple && !horizontalAtStart(panel) &&
				headingToMenu(panel, x, y, dx, dy)) {
				mode = 'approach'
				rebase()
				pan.release()
				return
			}
			mode = 'initial'
			pan.move(dx, dy)
		}

		/** 位移优先用屏幕坐标，微信缺少时沿用起点的视口坐标。菜单命中始终用视口坐标。 */
		function move(point: Point) {
			if (ended) return
			dx = (point.screenX ?? point.clientX) - fromX
			dy = (point.screenY ?? point.clientY) - fromY
			if (!Number.isFinite(dx) || !Number.isFinite(dy) ||
				!Number.isFinite(point.clientX) || !Number.isFinite(point.clientY)) {
				stop(false)
				return
			}
			if (!moved && Math.hypot(dx, dy) <= PREVIEW_SLOP) return
			moved = true
			x = point.clientX
			y = point.clientY
			follow()
		}

		watchMenu()
		return { watchMenu, update, follow, move, moved: () => moved, finish: () => stop(true), cancel: () => stop(false) }
	}

	const primary = press(startX, startY)
	active = primary

	/** 仅弹层就绪后才开始移动，初始量测使用未变换的坐标。 */
	function bindDrag(drag: PreviewPan) {
		pan = drag
		active?.follow()
	}

	/** 一个预览只接管一个菜单，多个候选时保留各自点按。 */
	function bind(menu: SlideTarget, frame?: UniElement | null) {
		if (target != null) {
			multiple = true
			active?.cancel()
			return
		}
		target = menu
		active?.watchMenu()
		// 作用域插槽晚于首轮量测时，直接接续仍按住的手指。
		if (pendingMenu) void measure(frame)
		return () => {
			active?.cancel()
			target = null
			bounds = null
		}
	}

	/** 量测只用于滑选。节点无响应或途中松手时立即放行预览。 */
	async function measure(frame?: UniElement | null) {
		if (active == null || multiple || scrollable || abortRead != null) return
		pendingMenu = target == null
		if (target == null) return
		const contact = active
		const gx = pan?.x() ?? 0
		const gy = pan?.y() ?? 0
		const interrupted = new Promise<null>(resolve => { abortRead = () => resolve(null) })
		const timeout = setTimeout(contact.cancel, 160)
		const element = target.element()
		const settled = panel
		const relative = frame != null && settled != null
		const read = relative ? readRelativeBounds(element, frame, settled) : readElementRect(element)
		const rect = await Promise.race([read, interrupted])
		clearTimeout(timeout)
		if (active !== contact) return
		abortRead = null
		if (!validBox(rect)) {
			contact.cancel()
			return
		}
		bounds = relative ? rect : { left: rect.left - gx, top: rect.top - gy, width: rect.width, height: rect.height }
		measuredLayout = target.layout.value
		contact.update()
	}

	/** 按页面坐标保存可见面板。重新排版时作废上一次菜单行的矩形。 */
	function layout(box: Bounds, pivot: number, scrolling: boolean) {
		if (panel != null && panel.left === box.left && panel.top === box.top &&
			panel.width === box.width && panel.height === box.height && scrollable === scrolling) return
		if (pan != null) active?.cancel()
		panel = box
		originX = box.left + pivot
		bounds = null
		scrollable = scrolling
	}

	/** 再次按住副本时，仅在缺少有效矩形时补测。 */
	function restart(x: number, y: number) {
		active?.cancel()
		active = press(x, y)
		if (bounds == null) void measure()
		return active
	}

	/** 手指停住时，菜单仍可能随卡片抬升或回弹而换行。 */
	function frame(zoom: number, shift: number) {
		scale = zoom
		offsetY = shift
		active?.update()
	}

	return {
		move: primary.move, finish: primary.finish, cancel: primary.cancel, moved: primary.moved,
		bind, bindDrag, layout, measure, frame, restart,
		cancelActive: () => active?.cancel(), settle: () => active?.update()
	}
}

export type PreviewSlide = ReturnType<typeof createPreviewSlide>
