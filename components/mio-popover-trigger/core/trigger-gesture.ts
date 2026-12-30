// #ifdef APP-IOS
import { useContextPress } from '@/shared/mio/context-press'
// #endif
import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { MioPopoverController } from '@/components/mio-popover/types'
import type { useRowHost } from '@/shared/mio/popover/row'
import { cancelPopoverHold, DEFAULT_HOLD_MS, PREVIEW_SLOP, trackPopoverHold } from '@/shared/mio/popover/hold'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { haptic } from '@/utils/mio/haptic'
import type { MioPopoverTriggerProps } from '../types'
import type { createTriggerMotion } from './trigger-motion'
import { createTriggerRequest } from './trigger-request'

// 手势确认时间与动效时长、系统偏好无关。
const LIFT_DELAY_MS = 100
// 支持预排版的宿主可利用按压末段挂载和量测，轻点与快速滑动不创建菜单。
const PREPARE_LEAD_MS = 140

type Point = { screenX: number, screenY: number, clientX: number, clientY: number }
type TriggerOptions = {
	radius: () => string | number | undefined
	host: ReturnType<typeof useRowHost>
	content: Ref<UniElement | null>
	motion: ReturnType<typeof createTriggerMotion>
	disabled: Readonly<Ref<boolean>>
	feedback: Readonly<Ref<boolean>>
	holdDuration: Readonly<Ref<number | undefined>>
}
type Hold = {
	id: number | null
	x: number
	y: number
	popover: MioPopoverController
	preview: ReturnType<typeof createTriggerRequest> | null
	stop: () => void
	untrack: () => void
	empty?: boolean
	released: boolean
}

/** 管理一次按压到预览退回的全过程。每个触发器只在按住时启动计时和身份监听。 */
export function useTriggerGesture(props: MioPopoverTriggerProps, anchor: Ref<UniElement | null>,
	{ motion, disabled, feedback, holdDuration, radius, host, content }: TriggerOptions, click: () => void, guardActive?: Ref<boolean>) {
	const hidden = ref(false)
	let current: Hold | null = null
	let timer: ReturnType<typeof setTimeout> | null = null
	let active = true
	let tap: { value: unknown, popover: MioPopoverController } | null = null
	let suppressClick = false
	// #ifdef APP-IOS
	const nativePress = useContextPress(props, anchor, disabled, () => { suppressClick = true }, host, content)
	// #endif
	// #ifdef WEB
	let lastTouch = -Infinity
	// #endif

	/** 正常松手从当前缩放平滑复位，副本退回时直接显示原尺寸。 */
	function release(mode: 'tap' | 'cancel' | 'restore') {
		const hold = current
		if (hold == null) return
		current = null
		hold.untrack()
		hold.stop()
		if (timer != null) clearTimeout(timer)
		timer = null
		if (guardActive != null) guardActive.value = false
		// #ifdef WEB
		if (hold.id == null) removeMouseListeners()
		// #endif
		hidden.value = false
		if (mode === 'restore') motion.reset()
		else motion.release()
		suppressClick = mode !== 'tap'
		if (suppressClick) tap = null
		hold.preview?.cancel()
	}

	/** 只撤回本卡片发出的请求，避免列表项复用或卸载时关闭别的预览。 */
	function dispose() {
		suppressClick = true
		tap = null
		if (current == null) motion.reset()
		else release('restore')
	}

	/** 离页后忽略队列里迟到的触点和点击。 */
	function suspend() {
		active = false
		// #ifdef APP-IOS
		nativePress.suspend()
		// #endif
		dispose()
	}

	/** 只有进入长按末段才创建滑选和预览请求。 */
	function preview(hold: Hold) {
		return hold.preview ??= createTriggerRequest(anchor, hold, props.value, motion.scale, () => ({
			previewRadius: radius(), previewRow: host?.row.value != null
		}), value => {
			if (current !== hold) return
			if (value) {
				hidden.value = true
				motion.reset()
			} else release('restore')
		})
	}

	/** 长按成立才接管滑选、拦截点击并震动。 */
	async function activate(hold: Hold) {
		if (current !== hold) return
		// 量测期间首指就可能移动，不能等预览显示后才拦截。
		if (guardActive != null) guardActive.value = true
		timer = setTimeout(() => {
			if (current === hold) release('cancel')
		}, 600)
		let accepted = false
		try {
			accepted = await preview(hold).open()
		} catch {
			if (current === hold) dispose()
			return
		}
		if (current !== hold) return
		clearTimeout(timer)
		timer = null
		if (hold.released) hold.untrack()
		if (!accepted) release('cancel')
		else if (feedback.value) haptic('light')
	}

	/** 框架可能在松手后才派发点击，保留按下时的条目与控制器。 */
	function beginTap() {
		suppressClick = false
		tap = { value: props.value, popover: props.popover }
	}

	/** 给快速点击和滚动留出缓冲，随后只对内容层做一次缩放过渡。 */
	function start(point: Point, id: number | null) {
		const hold: Hold = {
			id, x: point.screenX ?? point.clientX, y: point.screenY ?? point.clientY,
			popover: props.popover, preview: null, released: false,
			untrack: trackPopoverHold(props.popover, () => interrupt(hold), id),
			stop: watch([() => props.value, () => props.popover, disabled], dispose, { flush: 'sync' })
		}
		current = hold
		// 禁用只关闭长按。移动、末点和取消仍参与轻点判定。
		if (disabled.value) return
		// 一次按压只读取一次时长，避免改档后提前确认或重复预排版。
		const ms = holdDuration.value
		const duration = ms != null && ms >= 1 && ms <= 2147483647 ? Math.round(ms) : DEFAULT_HOLD_MS
		const deadline = Date.now() + duration
		timer = setTimeout(() => beginLift(hold, deadline), Math.min(LIFT_DELAY_MS, duration))
	}

	/** 空菜单不挂载浮层。松手后完成三次轻震，离页、换行或新按压会取消余下反馈。 */
	function emptyFeedback(hold: Hold, remaining = 3) {
		if (current !== hold) return
		hold.empty = true
		if (!feedback.value) return release('cancel')
		haptic('light')
		if (remaining === 1) release('cancel')
		else timer = setTimeout(() => emptyFeedback(hold, remaining - 1), 60)
	}

	/** 浮起前询问宿主。无预览时不量测，按满时长后仍需拦截补发的点击。 */
	function beginLift(hold: Hold, deadline: number) {
		if (current !== hold) return
		let available = false
		try {
			available = hold.popover.canPreview?.(props.value) !== false
		} catch (error) {
			console.warn('[mio-popover-trigger] 检查预览失败', error)
		}
		if (current !== hold) return
		// 预排版和正式打开共用按下时确定的截止时间。
		const confirm = () => {
			if (current !== hold) return
			if (!available) return release('cancel')
			if (hold.popover.isEmpty?.(props.value)) return emptyFeedback(hold)
			void activate(hold)
		}
		const left = deadline - Date.now()
		if (left <= 0) return confirm()
		if (available) motion.lift(left)
		if (!available || hold.popover.prepare == null || left <= PREPARE_LEAD_MS) {
			timer = setTimeout(confirm, left)
			return
		}
		timer = setTimeout(() => {
			if (current !== hold) return
			timer = setTimeout(confirm, Math.max(0, deadline - Date.now()))
			if (!hold.popover.isEmpty?.(props.value)) void preview(hold).prepare()
		}, left - PREPARE_LEAD_MS)
	}

	/** 鼠标和末次触点沿用行按压的移动容差。 */
	function moved(hold: Hold, point: Point) {
		return Math.abs((point.screenX ?? point.clientX) - hold.x) > PREVIEW_SLOP ||
			Math.abs((point.screenY ?? point.clientY) - hold.y) > PREVIEW_SLOP
	}

	/** 交接前取消长按，预览已经打开后只取消滑选。 */
	function interrupt(hold: Hold) {
		if (!hold.preview?.opened) release('cancel')
		else {
			if (guardActive != null) guardActive.value = false
			hold.untrack()
			hold.preview.slide?.cancel()
		}
	}

	/** 先松手后才量测完成时，仍要允许关闭或换卡撤销这次等待。 */
	function finishSlide(hold: Hold) {
		if (guardActive != null) guardActive.value = false
		hold.released = true
		if (hold.preview?.opened) hold.untrack()
		hold.preview?.slide?.finish()
	}

	/** 只跟踪首指，额外触点会中断尚未交接的长按。 */
	function onTouchStart(event: UniTouchEvent) {
		if (!active) return
		if (current?.preview?.opened) {
			interrupt(current)
			return
		}
		// 第二指落在另一张卡片时，首指所在的触发器收不到 touchstart。
		cancelPopoverHold(props.popover)
		const point = event.changedTouches[0] ?? event.touches[0]
		if (event.touches.length !== 1 || point == null) {
			suppressClick = true
			return
		}
		beginTap()
		// #ifdef APP-IOS
		// UIKit 接管时只保留轻点身份，不运行自绘计时和反馈。
		if (!disabled.value && nativePress.start(point, radius)) return
		// #endif
		start(point, point.identifier)
	}

	/** 长按前让出列表滚动，已交接的首指仍在原卡片上派发移动事件。 */
	function onTouchMove(event: UniTouchEvent) {
		// #ifdef APP-IOS
		nativePress.move(event)
		// #endif
		const hold = current
		if (hold?.id == null) return
		const point = findTouch(event.changedTouches, hold.id) ?? findTouch(event.touches, hold.id)
		if (event.touches.length !== 1 || point == null) {
			interrupt(hold)
			return
		}
		const slide = hold.preview?.slide
		if (slide == null) {
			if (moved(hold, point)) release('cancel')
			return
		}
		event.stopPropagation?.()
		event.preventDefault?.()
		slide.move(point)
	}

	/** 只结束起始触点，长按后的普通点击交给入口拦截。 */
	function onTouchEnd(event: UniTouchEvent) {
		// #ifdef APP-IOS
		if (nativePress.end(event)) return
		// #endif
		// #ifdef WEB
		lastTouch = Date.now()
		// #endif
		const hold = current
		if (hold?.id == null || hold.empty || !touchHasEnded(event, hold.id)) return
		if (event.touches.length > 0) {
			interrupt(hold)
			return
		}
		const point = findTouch(event.changedTouches, hold.id)
		const slide = hold.preview?.slide
		if (slide != null) {
			// #ifdef WEB
			// 阻止松手后的合成点击落在刚浮起的预览或菜单上。
			event.preventDefault?.()
			// #endif
			if (point != null) slide.move(point)
			finishSlide(hold)
			return
		}
		release(point != null && moved(hold, point) ? 'cancel' : 'tap')
	}

	/** 系统接管触摸时仅撤销未打开的操作。 */
	function onTouchCancel(event: UniTouchEvent) {
		// #ifdef APP-IOS
		if (nativePress.end(event)) {
			suppressClick = true
			return
		}
		// #endif
		const hold = current
		if (hold?.id == null || (event.changedTouches.length > 0 && !touchHasEnded(event, hold.id))) return
		interrupt(hold)
	}

	/** 行内点击先于外壳冒泡，二者读取同一次轻点判定，由外壳消费。 */
	function canClick() {
		return active && current == null && !suppressClick &&
			(tap == null || (Object.is(tap.value, props.value) && tap.popover === props.popover))
	}

	/** 由框架派发普通点击，忽略长按和滑动后的合成点击。 */
	function onClick() {
		if (!active || current != null) return
		const allowed = canClick()
		tap = null
		suppressClick = false
		if (allowed) click()
	}

	/** Web 只接收左键，忽略触摸后生成的模拟鼠标事件。 */
	function onMouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (!active || event.button !== 0 || current != null || Date.now() - lastTouch < 700) return
		cancelPopoverHold(props.popover)
		beginTap()
		start(event, null)
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', mouseCancel)
		// #endif
	}

	// #ifdef WEB
	/** 长按前移动取消，长按后将移动交给预览和菜单。 */
	function mouseMove(event: MouseEvent) {
		const hold = current
		if (hold == null) return
		const slide = hold.preview?.slide
		if (slide != null) slide.move(event)
		else if (moved(hold, event)) release('cancel')
	}

	/** 鼠标松开补采末点，原地松开则保留预览。 */
	function mouseUp(event: MouseEvent) {
		if (event.button !== 0) return
		removeMouseListeners()
		const hold = current
		if (hold == null || hold.empty) return
		const slide = hold.preview?.slide
		if (slide != null) {
			slide.move(event)
			finishSlide(hold)
		} else release(moved(hold, event) ? 'cancel' : 'tap')
	}

	/** 窗口失焦时放弃等待中的长按。 */
	function mouseCancel() {
		removeMouseListeners()
		if (current != null) interrupt(current)
	}

	/** 仅在鼠标按住期间保留全局事件。 */
	function removeMouseListeners() {
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', mouseCancel)
	}
	// #endif

	return { hidden, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onMouseDown, onClick, canClick,
		suspend, resume: () => { active = true } }
}
