import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { DRAG_SLOP, findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import type { TooltipProps } from '../types'

const HOLD_MS = 400
const SYNTHETIC_MOUSE_MS = 700

type Hold = { id: number | null, x: number, y: number, active: boolean }

/** 管理锚点的交互意图。受控实例等待父级回传，停留时间从气泡实际显示开始算。 */
export function useTooltipTrigger(props: TooltipProps, request: (visible: boolean) => void, shown: Ref<boolean>) {
	const trigger = computed(() => props.trigger ?? 'click')
	const local = ref(false)
	const wanted = computed(() => !props.disabled && (props.visible ?? local.value))
	const tapped = ref(false)
	let hovered = false
	let focused = false
	let lastTouch = -Infinity
	let hold: Hold | null = null
	let holdTimer: ReturnType<typeof setTimeout> | null = null
	let closeTimer: ReturnType<typeof setTimeout> | null = null

	/** 只向调用方报告一次由锚点触发的显隐变化。 */
	function change(next: boolean) {
		if (props.disabled || trigger.value === 'manual' || wanted.value === next) return
		if (props.visible === undefined) local.value = next
		request(next)
	}

	/** 取消上一轮点击的延迟关闭。 */
	function stopClose() {
		if (closeTimer != null) clearTimeout(closeTimer)
		closeTimer = null
	}

	/** 触屏的悬停提示沿用点击规则。焦点、长按和手动提示不计时。 */
	function scheduleClose() {
		stopClose()
		if (!wanted.value || !shown.value || (trigger.value !== 'click' && !tapped.value)) return
		const delay = props.duration ?? 2000
		if (!Number.isFinite(delay) || delay <= 0) return
		closeTimer = setTimeout(() => {
			closeTimer = null
			change(false)
		}, Math.min(delay, 2147483647))
	}

	/** 触摸后浏览器可能补发悬停与聚焦，交给随后的一次 click 处理。 */
	function recentTouch() {
		return Date.now() - lastTouch < SYNTHETIC_MOUSE_MS
	}

	/** 长按结束产生的合成点击不切换气泡。 */
	function click() {
		if (props.disabled) return
		if (trigger.value === 'hover') {
			// #ifdef WEB
			if (!recentTouch() && (hovered || focused || !window.matchMedia?.('(hover: none)').matches)) return
			// #endif
			tapped.value = true
		} else if (trigger.value !== 'click') return
		change(!wanted.value)
	}

	/** 鼠标和焦点共享同一次显示，只有两者都离开才关闭。 */
	function hover(nextHover: boolean, nextFocus: boolean) {
		if (props.disabled || trigger.value !== 'hover' || recentTouch()) return
		const before = hovered || focused
		hovered = nextHover
		focused = nextFocus
		const after = hovered || focused
		// 触屏合成的焦点可能在数秒后才失去，不能打断本次点击计时。
		if (after) tapped.value = false
		if (before !== after) change(after)
	}

	/** 松手、滚动或中断时取消计时并按需关闭已确认的长按。 */
	function release(close = true) {
		const previous = hold
		if (previous == null) return
		hold = null
		if (holdTimer != null) clearTimeout(holdTimer)
		holdTimer = null
		// #ifdef WEB
		if (previous.id == null) {
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', mouseUp)
		}
		// #endif
		if (close && previous.active) change(false)
	}

	/** 每次按压仅跟踪一个触点，鼠标使用 null 标识。 */
	function begin(id: number | null, x: number, y: number) {
		const pending = { id, x, y, active: false }
		hold = pending
		holdTimer = setTimeout(() => {
			if (hold !== pending) return
			holdTimer = null
			pending.active = true
			change(true)
		}, HOLD_MS)
	}

	/** 任意方向超过手势容差时让出给页面滚动。 */
	function move(x: number, y: number) {
		if (hold && (Math.abs(x - hold.x) > DRAG_SLOP || Math.abs(y - hold.y) > DRAG_SLOP)) release()
	}

	/** 第二指加入直接取消本次长按。 */
	function touchStart(event: UniTouchEvent) {
		if (props.disabled || trigger.value === 'manual') return
		lastTouch = Date.now()
		if (trigger.value === 'hover') hovered = focused = false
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
		if (props.disabled || trigger.value === 'manual') return
		lastTouch = Date.now()
		if (hold?.id != null && touchHasEnded(event, hold.id)) release()
	}

	/** Web 按住鼠标时，即使移出锚点也要收到松手或失焦。 */
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (props.disabled || trigger.value !== 'longpress' || hold || recentTouch() || event.button !== 0) return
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
		if (event.key === 'Escape' && !event.repeat) change(false)
	}
	watch([shown, wanted, trigger], ([visible, open, mode], _, cleanup) => {
		if (!visible || !open || mode === 'manual' || typeof window === 'undefined') return
		window.addEventListener('keydown', keyDown)
		cleanup(() => window.removeEventListener('keydown', keyDown))
	}, { immediate: true, flush: 'sync' })
	// #endif

	/** 页面离开或更换触发方式时清空本地状态，受控值仍由父级决定。 */
	function reset() {
		stopClose()
		release(false)
		hovered = focused = false
		tapped.value = false
		local.value = false
	}
	watch([trigger, () => props.disabled, () => props.visible !== undefined], reset, { flush: 'sync' })
	watch([wanted, shown, tapped, trigger, () => props.duration], scheduleClose, { immediate: true, flush: 'sync' })
	onScopeDispose(reset)

	return {
		wanted, click, touchStart, touchMove, touchEnd, touchCancel: touchEnd, mouseDown, reset,
		mouseEnter: () => hover(true, focused), mouseLeave: () => hover(false, focused),
		focusIn: () => hover(hovered, true), focusOut: () => hover(hovered, false)
	}
}
