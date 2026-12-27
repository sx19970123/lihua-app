import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { haptic } from '@/utils/mio/haptic'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import type { ElementBox as Bounds } from '@/utils/mio/components/measure'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { menuIndexAt } from './layout'
import type { MenuLayout } from './layout'

type Point = { clientX: number, clientY: number }
type Gesture = {
	id: number | null
	tapOnly: boolean
	dragged: boolean
	startX: number
	startY: number
	x: number
	y: number
	bounds: Bounds | null | undefined
	lastEnabled: number
	ended: boolean
}

/** 短菜单跟手滑选，长菜单交给滚动容器并保留普通点击。 */
export function createMenuGesture(layout: Readonly<Ref<MenuLayout>>, list: Ref<UniElement | null>,
	scrollable: Readonly<Ref<boolean>>, interactive: Readonly<Ref<boolean>>, select: (index: number) => void,
	hitArea?: Readonly<Ref<object>>, revealing?: Readonly<Ref<boolean>>) {
	const activeIndex = ref(-1)
	const tapOnly = computed(() => scrollable.value || revealing?.value === true)
	let current: Gesture | null = null
	let stopTracking: (() => void) | null = null
	let ignoreClickUntil = 0
	// #ifdef WEB
	let lastTouch = -Infinity
	// #endif
	let deadline: ReturnType<typeof setTimeout> | null = null

	/** 只允许命中当前仍可用的选项。 */
	function enabled(index: number) {
		const option = layout.value.cells[index]?.option
		return option != null && !option.disabled
	}

	/** 手势结束后忽略系统补发给起始行的点击。下一次按下可直接开始。 */
	function reset(suppressClick: boolean) {
		// #ifdef WEB
		if (current != null && current.id == null) removeMouseListeners()
		// #endif
		stopTracking?.()
		stopTracking = null
		if (deadline != null) clearTimeout(deadline)
		deadline = null
		current = null
		activeIndex.value = -1
		ignoreClickUntil = suppressClick ? Date.now() + 500 : 0
	}

	/** 取消本次操作并作废在途的矩形量测。 */
	function cancel() {
		if (current != null) reset(true)
	}

	/** 先清理触点再提交，允许页面在回调内关闭弹出层或刷新列表。 */
	function commit(fromPreview = false) {
		const index = activeIndex.value
		reset(true)
		if ((fromPreview ? !tapOnly.value : interactive.value) && enabled(index)) select(index)
	}

	/** 仅切换到另一有效项时轻震，经过空白或禁用项不重复触发。 */
	function highlight(g: Gesture) {
		if (g.bounds == null) return
		const index = menuIndexAt(layout.value, g.bounds, g.x, g.y)
		activeIndex.value = enabled(index) ? index : -1
		if (activeIndex.value < 0 || index === g.lastEnabled) return
		g.lastEnabled = index
		haptic('light')
	}

	/** 量测失败或超时只保留轻点，明显拖动时无法确定末点。 */
	function measureFailed(g: Gesture) {
		if (current !== g) return
		g.bounds = null
		if (g.dragged) cancel()
		else if (g.ended) commit()
	}

	/** 按下时量测一次，量测晚于手指移动时用最新坐标命中。 */
	async function measure(g: Gesture) {
		const bounds = await readElementRect(list.value)
		if (current !== g) return
		if (!validBox(bounds)) {
			measureFailed(g)
			return
		}
		g.bounds = bounds
		if (g.x !== g.startX || g.y !== g.startY) highlight(g)
		if (g.ended) commit()
	}

	/** 使用实际按下的行立即高亮，等菜单矩形返回后再跟踪跨行移动。 */
	function start(point: Point, id: number | null, index: number, bounds?: Bounds) {
		reset(false)
		const scrolling = scrollable.value
		const first = !tapOnly.value && enabled(index) ? index : -1
		const g: Gesture = {
			id, tapOnly: tapOnly.value, dragged: false, startX: point.clientX, startY: point.clientY,
			x: point.clientX, y: point.clientY, bounds, lastEnabled: first, ended: false
		}
		current = g
		// 长按首指由预览层换算坐标，普通手势只在触区与滚动模式不变时沿用原量测。
		const area = bounds == null ? hitArea?.value : undefined
		// 插槽重绘可能重建整组选项。只比较键和可用性，轻点只需跟踪起始行。
		const { cells, shape } = layout.value
		const initial = (g.tapOnly ? [cells[index]] : cells).map(cell => ({
			key: cell?.option.key, disabled: cell?.option.disabled === true, branch: cell?.branch
		}))
		stopTracking = watch(() => {
			if (bounds == null && (scrollable.value !== scrolling || hitArea?.value !== area)) return true
			// 揭示开始后旧的滑选坐标不再可靠。已按下的轻点可以跨过末帧。
			if (!g.tapOnly && tapOnly.value) return true
			const next = layout.value
			if (next.shape !== shape) return true
			return initial.some((item, i) => {
				const cell = next.cells[g.tapOnly ? index : i]
				return cell?.option.key !== item.key || (cell?.option.disabled === true) !== item.disabled
					|| cell?.branch !== item.branch
			})
		}, cancel, { flush: 'sync' })
		activeIndex.value = first
		if (!g.tapOnly && bounds == null) void measure(g)
		return g
	}

	/** 接续卡片首指。复用菜单的命中、选项监听和触感，允许在内容出现后提前确认。 */
	function beginSlide(bounds: Bounds) {
		const g = start({ clientX: bounds.left, clientY: bounds.top }, null, -1, bounds)
		return {
			move(x: number, y: number) {
				if (current !== g || g.tapOnly) return
				g.x = x
				g.y = y
				highlight(g)
			},
			// 离开菜单仅清除高亮，保留选项监听和上一次轻震的行。
			leave() {
				if (current === g) activeIndex.value = -1
			},
			finish() {
				if (current === g) commit(true)
			},
			cancel() {
				if (current === g) reset(true)
			}
		}
	}

	/** 长菜单的拖动只用于排除误点，短菜单按触点所在行实时高亮。 */
	function track(g: Gesture, point: Point) {
		if (point.clientX === g.x && point.clientY === g.y) return
		g.x = point.clientX
		g.y = point.clientY
		if (Math.abs(g.x - g.startX) > 5 || Math.abs(g.y - g.startY) > 5) g.dragged = true
		if (g.tapOnly) return
		if (g.bounds === null && g.dragged) cancel()
		else highlight(g)
	}

	/** 快速松手先于量测返回时，只等待本轮的最后一次命中。 */
	function finish(g: Gesture) {
		if (current !== g) return
		if (g.tapOnly) {
			reset(g.dragged)
			return
		}
		if (g.bounds === undefined && (g.dragged || g.x !== g.startX || g.y !== g.startY)) {
			g.ended = true
			deadline = setTimeout(() => measureFailed(g), 160)
			return
		}
		commit()
	}

	/** 多指操作取消滑选，避免另一根手指改变选项。 */
	function onTouchStart(event: UniTouchEvent, index: number) {
		if (!interactive.value || event.touches.length !== 1) {
			reset(true)
			return
		}
		const point = event.changedTouches[0] ?? event.touches[0]
		if (point != null) start(point, point.identifier, index)
	}

	/** 滑选时阻止页面跟随移动，滚动模式交给容器。 */
	function onTouchMove(event: UniTouchEvent) {
		const g = current
		if (g == null || g.id == null || g.ended) return
		// 第二指可能按在其他元素上，菜单收不到对应的 touchstart。
		if (event.touches.length > 1) return cancel()
		const point = findTouch(event.changedTouches, g.id) ?? findTouch(event.touches, g.id)
		if (point == null) return
		if (!g.tapOnly) event.preventDefault?.()
		track(g, point)
	}

	/** 只在主触点松开时补采末点。 */
	function onTouchEnd(event: UniTouchEvent) {
		// #ifdef WEB
		lastTouch = Date.now()
		// #endif
		const g = current
		if (g == null) {
			// 入场期间按住、动画结束后才松开，也要拦住合成点击。
			reset(true)
			return
		}
		if (g.id == null || g.ended || !touchHasEnded(event, g.id)) return
		if (event.touches.length > 0) return cancel()
		// #ifdef WEB
		// 短菜单已在松手时提交，阻止浏览器把补发的点击落到原位换入的返回行。
		if (!g.tapOnly) event.preventDefault?.()
		// #endif
		const point = findTouch(event.changedTouches, g.id)
		if (point != null) track(g, point)
		finish(g)
	}

	/** 系统打断手势时清除高亮，不应用当前选项。 */
	function onTouchCancel(event: UniTouchEvent) {
		const id = current?.id
		if (id != null && (event.changedTouches.length === 0 || findTouch(event.changedTouches, id) != null)) cancel()
	}

	/** Web 鼠标拖选共用触摸命中逻辑，跳过触摸后合成的鼠标事件。 */
	function onMouseDown(event: MouseEvent, index: number) {
		// #ifdef WEB
		if (!interactive.value) {
			reset(true)
			return
		}
		if (event.button !== 0 || Date.now() - lastTouch < 700) return
		start(event, null, index)
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', cancel)
		// #endif
	}

	// #ifdef WEB
	/** 移出菜单仍跟踪鼠标，允许重新滑入。 */
	function mouseMove(event: MouseEvent) {
		if (current != null && !current.ended) track(current, event)
	}

	/** 只在左键松开时提交，其他按键不打断拖选。 */
	function mouseUp(event: MouseEvent) {
		if (event.button !== 0) return
		const g = current
		removeMouseListeners()
		if (g == null || g.ended) return
		track(g, event)
		finish(g)
	}

	/** 仅在拖选期间监听窗口。 */
	function removeMouseListeners() {
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', cancel)
	}
	// #endif

	/** 处理滚动列表的点击和未产生按压事件的辅助输入。 */
	function onClick(index: number) {
		if (interactive.value && current == null && Date.now() >= ignoreClickUntil && enabled(index)) select(index)
	}

	return { activeIndex, tapOnly, beginSlide, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onMouseDown, onClick, cancel }
}
