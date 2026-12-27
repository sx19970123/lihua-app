import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import type { MioProgressProps } from '../types'

type Flag = Readonly<Ref<boolean>>

/** 固定触区只量宽度，轨道展开和读数位移均不改变观察目标。 */
export function useProgressRail(props: MioProgressProps, hidden: Flag) {
	const rail = shallowRef<UniElement | null>(null)
	const length = ref(0)
	let revision = 0
	let pending: { element: UniElement, result: ReturnType<typeof readElementRect> } | undefined
	let disconnect: (() => void) | null = null
	const rootStyle = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const next = normalizeStyleObject(props.rootStyle)
		if (!previous) return next
		const keys = Object.keys(next)
		return keys.length === Object.keys(previous).length && keys.every(key => next[key] === previous[key])
			? previous : next
	})

	/** 同一轮布局与视口判断只读一次。下一轮无需等待旧请求，换轨或隐藏后丢弃迟到的宽度。 */
	function measure() {
		const element = rail.value
		if (!element || hidden.value) return Promise.resolve(null)
		if (pending?.element === element) return pending.result
		const turn = ++revision
		const result = readElementRect(element).then(box => {
			if (turn === revision && !hidden.value && element === rail.value && validBox(box)) length.value = box.width
			return box
		})
		pending = { element, result }
		Promise.resolve().then(() => { pending = undefined })
		return result
	}

	watch([rail, hidden], ([element, off], [old], cleanup) => {
		if (element !== old) length.value = 0
		if (!element || off) return
		disconnect = observeElementSize(element, measure)
		measure()
		cleanup(() => {
			revision++
			pending = undefined
			disconnect?.()
			disconnect = null
		})
	}, { flush: 'post' })
	watch([rootStyle, () => props.rootClass], measure, { flush: 'post' })
	/** 无尺寸观察器时，按住前补取最新布局。 */
	function refresh() {
		if (!disconnect || !length.value) measure()
	}
	return { rail, length, rootStyle, refresh, measure }
}

/** 只跟踪按住和松开，滑动交给页面。触摸、鼠标与键盘共用一条可折返的时间线。 */
export function useProgressInteraction(enabled: Flag, full: Flag, reduced: Flag, refresh: () => void) {
	const press = ref(0)
	const desktop = ref('')
	// 首指滑出触区仍保持展开，直到抬手或系统取消。移动事件继续交给页面。
	const touch = usePressFeedback({
		disabled: () => !enabled.value || !!desktop.value,
		movementTolerance: Infinity
	})
	const held = computed(() => enabled.value && (touch.pressed.value || !!desktop.value))
	const shape = createNumberTrack()
	let lastTouch = -Infinity

	/** 只在按住期间监听窗口，切出窗口时也要收回。 */
	function release() {
		// #ifdef WEB
		if (!desktop.value) return
		if (desktop.value === 'mouse') window.removeEventListener('mouseup', release)
		window.removeEventListener('blur', release)
		desktop.value = ''
		// #endif
	}

	/** 忽略触摸后合成的鼠标事件。 */
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (!enabled.value || held.value || event.button !== 0 || Date.now() - lastTouch < 700) return
		window.addEventListener('mouseup', release)
		window.addEventListener('blur', release)
		desktop.value = 'mouse'
		// #endif
	}

	/** 空格和回车按住预览，按键自动重复不会重新起播。 */
	function keyDown(event: KeyboardEvent) {
		// #ifdef WEB
		if (!enabled.value || (event.key !== ' ' && event.key !== 'Enter')) return
		event.preventDefault()
		if (held.value || event.repeat) return
		window.addEventListener('blur', release)
		desktop.value = event.key
		// #endif
	}

	/** 只释放启动预览的按键。焦点离开轨道也结束键盘预览。 */
	function keyUp(event?: KeyboardEvent) {
		if (desktop.value !== 'mouse' && (!event || event.key === desktop.value)) release()
	}

	/** 首指起按才展开，额外触点不能接管。 */
	function touchStart(event: UniTouchEvent) {
		lastTouch = Date.now()
		if (event.touches.length === 1) touch.start(event)
	}

	/** 松开或取消后抑制兼容鼠标按下。 */
	function touchEnd(event: UniTouchEvent) {
		lastTouch = Date.now()
		touch.end(event)
	}

	watch([held, enabled, full, reduced], ([down, active, animate, instant], [wasDown]) => {
		if (!active) {
			touch.cancel()
			release()
		}
		if (down && !wasDown) refresh()
		const target = down ? 1 : 0
		shape.capture()
		const duration = !active || instant ? 0 : (animate ? 270 : 120) * Math.abs(target - press.value)
		shape.tween(press.value, target, duration, value => { press.value = value })
	}, { flush: 'sync' })
	onBeforeUnmount(() => {
		release()
		shape.cancel()
	})
	return { press, held, mouseDown, keyDown, keyUp, touchStart, touchMove: touch.move, touchEnd, touchCancel: touch.cancelTouch }
}
