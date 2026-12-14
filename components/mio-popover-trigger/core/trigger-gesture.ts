// @mio:standard
// #ifdef APP-IOS
import { useContextPress } from '@/shared/mio/context-press'
// #endif
// @mio:end
import { ref, shallowRef, watch } from 'vue'
import type { Ref } from 'vue'
import type { MioPopoverController, MioPopoverRequest } from '@/components/mio-popover/types'
import { cancelPopoverHold, trackPopoverHold } from '@/shared/mio/popover/hold'
import { PREVIEW_SLOP } from '@/shared/mio/popover/preview-pan'
import { createPreviewSlide } from '@/shared/mio/popover/slide'
import type { PreviewSlide } from '@/shared/mio/popover/slide'
import { readElementRect } from '@/utils/mio/components/measure'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { haptic } from '@/utils/mio/haptic'
import type { MioPopoverTriggerProps } from '../types'

const PRESS = { delay: 70, hold: 400, scale: 0.965, transition: '280ms' }
// 对齐系统长按菜单：短暂静止后浮起，确认前留一点时间停在交接尺寸。
const LIFT = { delay: 100, hold: 700, scale: 1.07, transition: '520ms' }
const RELEASE_MS = 150
// 支持预排版的宿主可利用按压末段挂载和量测，轻点与快速滑动不创建菜单。
const PREPARE_LEAD_MS = 140
const styles = {
	rest: { transitionDuration: '0ms', transform: 'scale(1)' },
	release: { transitionDuration: RELEASE_MS + 'ms', transform: 'scale(1)' }
}

type Point = { screenX: number, screenY: number, clientX: number, clientY: number }
type Hold = {
	id: number | null
	x: number
	y: number
	popover: MioPopoverController
	feedback: typeof PRESS
	slide: PreviewSlide | null
	prepared: MioPopoverRequest | null
	request: MioPopoverRequest | null
	stop: () => void
	untrack: () => void
	lifted: boolean
}

/** 管理一次按压到预览退回的全过程。每个触发器只在按住时启动计时和身份监听。 */
export function useTriggerGesture(props: MioPopoverTriggerProps, anchor: Ref<UniElement | null>, click: () => void,
	guardActive?: Ref<boolean>) {
	const hidden = ref(false)
	const lifting = ref(false)
	const contentStyle = shallowRef(styles.rest)
	let current: Hold | null = null
	let timer: ReturnType<typeof setTimeout> | null = null
	let lowering: ReturnType<typeof setTimeout> | null = null
	let suppressClick = false
	// @mio:standard
	// #ifdef APP-IOS
	const nativePress = useContextPress(props, anchor, () => { suppressClick = true })
	// #endif
	// @mio:end
	// #ifdef WEB
	let lastTouch = -Infinity
	// #endif

	/** 回落完成再恢复外壳裁剪，避免提前松手时卡片边缘突然被截断。 */
	function finishLift() {
		if (lowering != null) clearTimeout(lowering)
		lowering = null
		lifting.value = false
		contentStyle.value = styles.rest
	}

	/** 正常松手从当前缩放平滑复位，副本退回时直接显示原尺寸。 */
	function release(mode: 'tap' | 'cancel' | 'restore') {
		const hold = current
		if (hold == null) return
		current = null
		hold.untrack()
		hold.slide?.cancel()
		if (hold.prepared != null) hold.popover.cancel(hold.prepared)
		hold.stop()
		if (timer != null) clearTimeout(timer)
		timer = null
		if (guardActive != null) guardActive.value = false
		// #ifdef WEB
		if (hold.id == null) removeMouseListeners()
		// #endif
		hidden.value = false
		if (mode === 'restore') finishLift()
		else if (contentStyle.value !== styles.rest) {
			contentStyle.value = styles.release
			if (lifting.value) lowering = setTimeout(finishLift, RELEASE_MS)
		}
		suppressClick = mode !== 'tap'
	}

	/** 只撤回本卡片发出的请求，避免列表项复用或卸载时关闭别的预览。 */
	function dispose() {
		if (lowering != null) finishLift()
		const hold = current
		release('restore')
		if (hold?.request != null) hold.popover.cancel(hold.request)
	}

	/** 始终量测未缩放的外壳，旧请求不得读取复用后的卡片。 */
	async function readRect(hold: Hold) {
		if (current !== hold) return null
		const element = anchor.value
		const rect = await readElementRect(element)
		if (current !== hold || element !== anchor.value || rect == null) return null
		return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
	}

	/** 预排版和直接打开共用一份请求，原卡始终保留到确认长按。 */
	async function makeRequest(hold: Hold, slide: PreviewSlide): Promise<MioPopoverRequest | null> {
		const rect = await readRect(hold)
		if (rect == null) return null
		const request: MioPopoverRequest = {
			value: props.value, rect, scale: hold.feedback.scale, slide,
			readRect: () => readRect(hold),
			setHidden(value) {
				if (current !== hold) return
				if (hold.prepared === request) {
					if (!value) hold.prepared = null
					return
				}
				if (hold.request !== request) return
				if (value) hidden.value = true
				else release('restore')
			}
		}
		return request
	}

	/** 计时仍由原触点控制，提前松手或滚动照常取消。 */
	async function prepare(hold: Hold) {
		const next = await makeRequest(hold, createPreviewSlide(hold.x, hold.y))
		if (next == null || current !== hold || hold.slide != null) return
		hold.prepared = next
		try {
			if (!hold.popover.prepare?.(next)) hold.prepared = null
		} catch {
			hold.prepared = null
			hold.popover.cancel(next)
		}
	}

	/** 长按成立才接管滑选、拦截点击并震动。 */
	async function activate(hold: Hold) {
		if (current !== hold) return
		hold.slide = hold.prepared?.slide ?? createPreviewSlide(hold.x, hold.y)
		// 量测期间首指就可能移动，不能等预览显示后才拦截。
		if (guardActive != null) guardActive.value = true
		timer = setTimeout(() => {
			if (current === hold) release('cancel')
		}, 600)
		const request = hold.prepared ?? await makeRequest(hold, hold.slide)
		if (current !== hold) return
		clearTimeout(timer)
		timer = null
		if (request == null) {
			release('cancel')
			return
		}
		hold.prepared = null
		hold.request = request
		if (hold.lifted) hold.untrack()
		let accepted = false
		try {
			accepted = hold.popover.open(request)
		} catch {
			if (current === hold) dispose()
			return
		}
		if (current !== hold) return
		if (accepted) haptic('light')
		else {
			release('cancel')
			hold.popover.cancel(request)
		}
	}

	/** 给快速点击和滚动留出缓冲，随后只对内容层做一次缩放过渡。 */
	function start(point: Point, id: number | null) {
		suppressClick = false
		if (props.disabled) return
		const feedback = props.popover.liftOnHold ? LIFT : PRESS
		const hold: Hold = {
			id, x: point.screenX ?? point.clientX, y: point.screenY ?? point.clientY,
			popover: props.popover, feedback, slide: null, prepared: null, request: null, lifted: false,
			untrack: trackPopoverHold(props.popover, () => interrupt(hold)),
			stop: watch([() => props.value, () => props.popover, () => props.disabled], dispose, { flush: 'sync' })
		}
		current = hold
		const deadline = Date.now() + feedback.hold
		timer = setTimeout(() => {
			if (current !== hold) return
			lifting.value = feedback === LIFT
			contentStyle.value = { transitionDuration: feedback.transition, transform: 'scale(' + feedback.scale + ')' }
			const confirm = () => { void activate(hold) }
			const left = deadline - Date.now()
			if (hold.popover.prepare == null || left <= PREPARE_LEAD_MS) {
				timer = setTimeout(confirm, Math.max(0, left))
				return
			}
			timer = setTimeout(() => {
				if (current !== hold) return
				timer = setTimeout(confirm, Math.max(0, deadline - Date.now()))
				void prepare(hold)
			}, left - PREPARE_LEAD_MS)
		}, feedback.delay)
	}

	/** 鼠标和末次触点沿用行按压的移动容差。 */
	function moved(hold: Hold, point: Point) {
		return Math.abs((point.screenX ?? point.clientX) - hold.x) > PREVIEW_SLOP ||
			Math.abs((point.screenY ?? point.clientY) - hold.y) > PREVIEW_SLOP
	}

	/** 交接前取消长按，预览已经打开后只取消滑选。 */
	function interrupt(hold: Hold) {
		if (hold.request == null) release('cancel')
		else {
			if (guardActive != null) guardActive.value = false
			hold.untrack()
			hold.slide?.cancel()
		}
	}

	/** 先松手后才量测完成时，仍要允许关闭或换卡撤销这次等待。 */
	function finishSlide(hold: Hold) {
		if (guardActive != null) guardActive.value = false
		hold.lifted = true
		if (hold.request != null) hold.untrack()
		hold.slide?.finish()
	}

	/** 只跟踪首指，额外触点会中断尚未交接的长按。 */
	function onTouchStart(event: UniTouchEvent) {
		if (current?.request != null) {
			interrupt(current)
			return
		}
		// 第二指落在另一张卡片时，首指所在的触发器收不到 touchstart。
		cancelPopoverHold(props.popover)
		if (lowering != null) finishLift()
		if (props.disabled) {
			suppressClick = event.touches.length !== 1
			return
		}
		const point = event.changedTouches[0] ?? event.touches[0]
		if (event.touches.length !== 1 || point == null) {
			suppressClick = true
			return
		}
		// @mio:standard
		// #ifdef APP-IOS
		// 原生已备好本次选项时，不运行自绘的缩放、长按计时和震动。
		if (nativePress.start(point)) {
			suppressClick = false
			return
		}
		// #endif
		// @mio:end
		start(point, point.identifier)
	}

	/** 长按前让出列表滚动，已交接的首指仍在原卡片上派发移动事件。 */
	function onTouchMove(event: UniTouchEvent) {
		// @mio:standard
		// #ifdef APP-IOS
		nativePress.move(event)
		// #endif
		// @mio:end
		const hold = current
		if (hold?.id == null) return
		const point = findTouch(event.changedTouches, hold.id) ?? findTouch(event.touches, hold.id)
		if (event.touches.length !== 1 || point == null) {
			interrupt(hold)
			return
		}
		if (hold.slide == null) {
			if (moved(hold, point)) release('cancel')
			return
		}
		event.stopPropagation?.()
		event.preventDefault?.()
		hold.slide.move(point)
	}

	/** 只结束起始触点，长按后的普通点击交给入口拦截。 */
	function onTouchEnd(event: UniTouchEvent) {
		// @mio:standard
		// #ifdef APP-IOS
		if (nativePress.end(event)) return
		// #endif
		// @mio:end
		// #ifdef WEB
		lastTouch = Date.now()
		// #endif
		const hold = current
		if (hold?.id == null || !touchHasEnded(event, hold.id)) return
		if (event.touches.length > 0) {
			interrupt(hold)
			return
		}
		const point = findTouch(event.changedTouches, hold.id)
		if (hold.slide != null) {
			if (point != null) hold.slide.move(point)
			finishSlide(hold)
			return
		}
		release(point != null && moved(hold, point) ? 'cancel' : 'tap')
	}

	/** 系统接管触摸时仅撤销未打开的操作。 */
	function onTouchCancel(event: UniTouchEvent) {
		// @mio:standard
		// #ifdef APP-IOS
		if (nativePress.end(event)) {
			suppressClick = true
			return
		}
		// #endif
		// @mio:end
		const hold = current
		if (hold?.id == null || (event.changedTouches.length > 0 && !touchHasEnded(event, hold.id))) return
		interrupt(hold)
	}

	/** 由框架派发普通点击，忽略长按和滑动后的合成点击。 */
	function onClick() {
		if (current != null) return
		if (!suppressClick) click()
		suppressClick = false
	}

	/** Web 只接收左键，忽略触摸后生成的模拟鼠标事件。 */
	function onMouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (event.button !== 0 || current != null || Date.now() - lastTouch < 700) return
		cancelPopoverHold(props.popover)
		if (lowering != null) finishLift()
		start(event, null)
		if (props.disabled) return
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
		if (hold.slide != null) hold.slide.move(event)
		else if (moved(hold, event)) release('cancel')
	}

	/** 鼠标松开补采末点，原地松开则保留预览。 */
	function mouseUp(event: MouseEvent) {
		if (event.button !== 0) return
		removeMouseListeners()
		const hold = current
		if (hold == null) return
		if (hold.slide != null) {
			hold.slide.move(event)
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

	return { hidden, lifting, contentStyle, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onMouseDown, onClick, dispose }
}
