import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { DRAG_SLOP, findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import type { TooltipProps } from '../types'

const HOLD_MS = 400
const HOVER_MS = 150
const SYNTHETIC_MOUSE_MS = 700

type Hold = { id: number | null, x: number, y: number, timer?: ReturnType<typeof setTimeout> }

/** 管理锚点的交互意图。受控实例等待父级回传，停留时间从气泡实际显示开始算。 */
export function useTooltipTrigger(props: TooltipProps, request: (visible: boolean) => void, shown: Ref<boolean>,
	disabled: Readonly<Ref<boolean>>) {
	const trigger = computed(() => props.trigger ?? 'click')
	const local = ref(false)
	const wanted = computed(() => !disabled.value && (props.visible ?? local.value))
	const tapped = ref(false)
	const hoverTimer = shallowRef<ReturnType<typeof setTimeout> | null>(null)
	let closeTimer: ReturnType<typeof setTimeout> | undefined
	let hovered = false
	let focused = false
	let lastTouch = -Infinity
	let hold: Hold | null = null

	/** 只向调用方报告一次由锚点触发的显隐变化。 */
	function change(next: boolean) {
		if (disabled.value || trigger.value === 'manual' || wanted.value === next) return
		if (props.visible === undefined) local.value = next
		request(next)
	}

	/** 扫过锚点时只撤销等待，不发出一对显隐请求。 */
	function stopHover() {
		if (hoverTimer.value == null) return
		clearTimeout(hoverTimer.value)
		hoverTimer.value = null
	}

	/** 触摸后浏览器可能补发悬停与聚焦，交给随后的一次 click 处理。 */
	function recentTouch() {
		return Date.now() - lastTouch < SYNTHETIC_MOUSE_MS
	}

	/** 长按结束产生的合成点击不切换气泡。 */
	function click() {
		if (disabled.value) return
		if (trigger.value === 'hover') {
			// #ifdef WEB
			if (!recentTouch() && (hovered || focused || !window.matchMedia?.('(hover: none)').matches)) return
			// #endif
			// 触摸可能被滚动取消，确认轻点后才接管已显示的悬停提示。
			hovered = focused = false
			tapped.value = true
		} else if (trigger.value !== 'click') return
		change(!wanted.value)
	}

	/** 只有鼠标首次移入需要等待。焦点或触屏已打开的气泡可以直接接续。 */
	function mouseEnter() {
		if (disabled.value || trigger.value !== 'hover' || recentTouch() || hovered || hoverTimer.value != null) return
		if (focused || wanted.value) return hover(true)
		hoverTimer.value = setTimeout(() => hover(true), HOVER_MS)
	}

	/** 聚焦时立即确认仍在等待的鼠标悬停，只有两者都离开才关闭。 */
	function hover(nextHover: boolean, nextFocus = focused) {
		if (disabled.value || trigger.value !== 'hover') return
		stopHover()
		const before = hovered || focused
		hovered = nextHover
		focused = nextFocus
		const after = hovered || focused
		// 触屏合成的焦点可能在数秒后才失去，不能打断本次点击计时。
		if (after) tapped.value = false
		if (before !== after) change(after)
	}

	/** 只过滤触屏合成的进入事件，已有的鼠标和焦点仍能正常离开。 */
	function focusIn() {
		if (!recentTouch()) hover(hovered || hoverTimer.value != null, true)
	}

	/** 迟到的合成失焦不能撤销新一轮鼠标等待。 */
	function focusOut() {
		if (focused) hover(hovered, false)
	}

	/** 松手、滚动或中断时取消计时并按需关闭已确认的长按。 */
	function release(close = true) {
		const previous = hold
		if (previous == null) return
		hold = null
		if (previous.timer != null) clearTimeout(previous.timer)
		// #ifdef WEB
		if (previous.id == null) {
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', mouseUp)
		}
		// #endif
		if (close && previous.timer == null) change(false)
	}

	/** 每次按压仅跟踪一个触点，鼠标使用 null 标识。 */
	function begin(id: number | null, x: number, y: number) {
		const pending: Hold = { id, x, y }
		hold = pending
		pending.timer = setTimeout(() => {
			if (hold !== pending) return
			pending.timer = undefined
			change(true)
		}, HOLD_MS)
	}

	/** 任意方向超过手势容差时让出给页面滚动。 */
	function move(x: number, y: number) {
		if (hold && (Math.abs(x - hold.x) > DRAG_SLOP || Math.abs(y - hold.y) > DRAG_SLOP)) release()
	}

	/** 第二指加入直接取消本次长按。 */
	function touchStart(event: UniTouchEvent) {
		if (disabled.value || trigger.value === 'manual') return
		lastTouch = Date.now()
		if (trigger.value === 'hover') stopHover()
		if (trigger.value !== 'longpress') return
		if (hold || event.touches.length !== 1) return release()
		const p = event.changedTouches[0] ?? event.touches[0]
		if (p) begin(p.identifier, p.screenX ?? p.clientX, p.screenY ?? p.clientY)
	}

	/** 使用首指屏幕坐标识别移动，页面位移不改变容差。 */
	function touchMove(event: UniTouchEvent) {
		if (hold?.id == null) return
		if (event.touches.length !== 1) return release()
		const p = findTouch(event.touches, hold.id)
		if (p) move(p.screenX ?? p.clientX, p.screenY ?? p.clientY)
		else release()
	}

	/** 其他触点先松开时继续等待首指。 */
	function touchEnd(event: UniTouchEvent) {
		if (disabled.value || trigger.value === 'manual') return
		lastTouch = Date.now()
		if (hold?.id != null && touchHasEnded(event, hold.id)) release()
	}

	/** Web 按住鼠标时，即使移出锚点也要收到松手或失焦。 */
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (disabled.value || trigger.value !== 'longpress' || hold || recentTouch() || event.button !== 0) return
		begin(null, event.clientX, event.clientY)
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', mouseUp)
		// #endif
	}

	// #ifdef WEB
	/** 追踪窗口内的鼠标位移。 */
	function mouseMove(event: MouseEvent) { move(event.clientX, event.clientY) }
	/** 松手或窗口失焦时释放鼠标。 */
	function mouseUp() { release() }
	/** 允许 Esc 关闭当前提示，保留锚点焦点和按键默认行为。 */
	function keyDown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.repeat) return
		stopHover()
		change(false)
	}
	watch([shown, wanted, trigger, hoverTimer], ([visible, open, mode, pending], _, cleanup) => {
		if (mode === 'manual' || typeof window === 'undefined' || (pending == null && !(visible && open))) return
		window.addEventListener('keydown', keyDown)
		if (pending != null) window.addEventListener('blur', stopHover)
		cleanup(() => {
			window.removeEventListener('keydown', keyDown)
			if (pending != null) window.removeEventListener('blur', stopHover)
		})
	}, { immediate: true, flush: 'sync' })
	// #endif

	/** 父级接管时即使显隐值没变，也要撤销原来那次点击的计时。 */
	function stopClose() {
		if (closeTimer != null) clearTimeout(closeTimer)
		closeTimer = undefined
	}

	/** 页面离开或更换触发方式时清空本地状态，受控值仍由父级决定。 */
	function reset() {
		stopClose()
		stopHover()
		release(false)
		hovered = focused = false
		tapped.value = false
		local.value = false
	}
	watch([trigger, disabled, () => props.visible !== undefined], reset, { flush: 'sync' })
	// 点击和触屏回退从实际显示时计时，关闭、换模式或卸载时同步撤销。
	watch([wanted, shown, tapped, trigger, () => props.duration], ([open, visible, tap, mode, duration]) => {
		stopClose()
		if (!open) return
		stopHover()
		if (!visible || (mode !== 'click' && !tap)) return
		const delay = duration ?? 2000
		if (!Number.isFinite(delay) || delay <= 0) return
		closeTimer = setTimeout(() => {
			closeTimer = undefined
			change(false)
		}, Math.min(delay, 2147483647))
	}, { immediate: true, flush: 'sync' })
	onScopeDispose(reset)

	return {
		wanted, click, touchStart, touchMove, touchEnd, touchCancel: touchEnd, mouseDown, reset,
		mouseEnter, mouseLeave: () => hover(false), focusIn, focusOut
	}
}
