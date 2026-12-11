import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { findTouch, touchHasEnded } from '@/utils/components/touch'
import { createSpringControl } from '@/utils/spring'
import type { SwitchProps, SwitchValue } from './types'

/** 管理单指拖动、吸附动画及异步提交，外部改值或锁定可接管在途操作。 */
export function useSwitchInteraction(props: SwitchProps, native: () => boolean, travel: () => number,
	measure: () => void, emitValue: (value: SwitchValue) => void) {
	const off = () => props.uncheckedValue ?? false
	const on = () => props.checkedValue ?? true
	const value = ref<SwitchValue>(props.modelValue ?? off())
	const endpoint = () => value.value === on() ? 1 : 0
	const progress = ref(endpoint())
	// 相对静止宽度的变化量：正值拉长，负值压短。
	const thumbStretch = ref(0)
	const thumbSpring = createSpringControl(250, 22, 0.001, 0.02)
	function animateThumb(to: number, velocity = 0) {
		thumbSpring.run(thumbStretch.value, to, velocity, stretch => { thumbStretch.value = stretch })
	}
	const pending = ref(false)
	const busy = computed(() => pending.value || props.loading === true)
	const guardedPress = ref(false)
	const waitingStretch = ref(0)
	const waitingSpring = createSpringControl(250, 22, 0.001, 0.02)
	watch(() => !native() && (guardedPress.value || busy.value), active => {
		waitingSpring.run(waitingStretch.value, active ? 0.13 : 0, 0, stretch => { waitingStretch.value = stretch })
	}, { immediate: true })
	// 等待与按压共用拉伸幅度；到站时的压缩仍可向内回弹。
	const visibleStretch = computed(() => Math.max(waitingStretch.value, Math.max(0, thumbStretch.value)) + Math.min(0, thumbStretch.value))
	let revision = 0
	let requestedValue: SwitchValue | undefined
	let timer: ReturnType<typeof setTimeout> | null = null
	let id: number | null = null
	let startX = 0, startY = 0, origin = 0
	let horizontal = false
	let dragProgress = 0
	let dragTravel = 1
	let lastTouch = -Infinity

	/** 切换渲染方式只清理画面和手势，正在等待的业务确认继续有效。 */
	function stopMotion() {
		if (timer != null) clearTimeout(timer)
		timer = null
		id = null
		guardedPress.value = false
		thumbSpring.cancel()
	}
	function resetMotion() {
		stopMotion()
		thumbStretch.value = 0
		progress.value = endpoint()
	}
	function invalidateRequest() {
		revision++
		requestedValue = undefined
		pending.value = false
	}
	watch(() => [props.modelValue, props.checkedValue, props.uncheckedValue], (next, prev) => {
		const accepted = requestedValue !== undefined && next[0] === requestedValue
			&& next[1] === prev[1] && next[2] === prev[2]
		invalidateRequest()
		value.value = props.modelValue ?? prev[0] ?? off()
		slideTo(endpoint(), accepted)
	})
	watch(() => !!(props.disabled || props.readonly), locked => {
		if (locked && (id != null || pending.value)) {
			invalidateRequest()
			resetMotion()
		}
	})
	watch(() => props.loading, loading => { if (loading && id != null) resetMotion() })
	watch(native, resetMotion, { flush: 'sync' })
	onBeforeUnmount(() => { invalidateRequest(); resetMotion(); waitingSpring.cancel() })

	/** 只移动到已确定的目标；外部改值与用户提交共用同一段动画。 */
	function slideTo(target: number, impact: boolean) {
		stopMotion()
		if (native()) {
			progress.value = target
			return
		}
		const from = progress.value
		const duration = Math.round(180 * Math.abs(target - from))
		const releaseStretch = thumbStretch.value
		// 靠近端点才松手时，把剩余形变交给弹簧，避免一帧内缩回原宽。
		const releaseFraction = Math.min(1, duration / 120)
		const started = Date.now()
		const frame = () => {
			const t = duration === 0 ? 1 : Math.min(1, (Date.now() - started) / duration)
			// 到边前仍有少量速度，压缩顺势接上滑行。
			const remaining = (1 - t) * (1 - 0.65 * t)
			progress.value = target + (from - target) * remaining
			thumbStretch.value = releaseStretch * (1 - (1 - remaining) * releaseFraction)
			if (t < 1) {
				timer = setTimeout(frame, 16)
				return
			}
			timer = null
			animateThumb(0, impact ? -2.9 : 0)
		}
		frame()
	}

	async function requestChange(target: number) {
		id = null
		guardedPress.value = false
		if (target === endpoint()) {
			slideTo(target, false)
			return
		}
		const next = target === 1 ? on() : off()
		const turn = ++revision
		if (props.beforeChange) {
			let allowed = false
			try {
				const result = props.beforeChange(next, value.value)
				if (typeof result === 'boolean') allowed = result
				else {
					pending.value = true
					allowed = await result
				}
			} catch { allowed = false }
			if (turn !== revision) return
			pending.value = false
			if (allowed !== true) {
				if (native()) progress.value = endpoint()
				return
			}
		}
		if (props.modelValue === undefined) {
			value.value = next
			slideTo(target, true)
			emitValue(next)
			return
		}
		// 父级可接受、忽略或改写请求。接受时由上面的 watcher 驱动一次动画。
		requestedValue = next
		emitValue(next)
		await nextTick()
		if (turn === revision) {
			requestedValue = undefined
			slideTo(endpoint(), false)
		}
	}

	/** 在当前位置开始跟踪，拖动阈值以内保留轻点语义。 */
	function start(key: number, x: number, y: number) {
		if (id != null || props.disabled || props.readonly || busy.value) return
		if (!props.beforeChange) stopMotion()
		measure()
		id = key
		startX = x
		startY = y
		origin = props.beforeChange ? endpoint() : progress.value
		dragProgress = origin
		horizontal = false
		if (props.beforeChange) guardedPress.value = true
		else animateThumb(0.13)
	}
	/** 判定横纵方向后按实际行程换算位置。 */
	function move(x: number, y: number) {
		const dx = x - startX
		const dy = y - startY
		if (!horizontal) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return
			if (Math.abs(dy) >= Math.abs(dx)) { resetMotion(); return }
			horizontal = true
			dragTravel = Math.max(1, travel())
		}
		dragProgress = Math.min(1, Math.max(0, origin + dx / dragTravel))
		if (!props.beforeChange) progress.value = dragProgress
	}
	/** 按松手位置提交一次，取消时吸附回已确认端。 */
	function end(cancel: boolean) {
		const target = horizontal ? Number(dragProgress >= 0.5) : 1 - endpoint()
		if (cancel) slideTo(endpoint(), false)
		else requestChange(target)
	}
	function touchStart(e: UniTouchEvent) {
		lastTouch = Date.now()
		const p = e.changedTouches[0]
		if (p) start(p.identifier, p.clientX, p.clientY)
	}
	function touchMove(e: UniTouchEvent) {
		if (id == null) return
		const p = findTouch(e.changedTouches, id)
		if (p) {
			move(p.clientX, p.clientY)
			if (id != null && horizontal) e.preventDefault()
		}
	}
	function touchEnd(e: UniTouchEvent, cancel: boolean) {
		lastTouch = Date.now()
		if (id == null || !touchHasEnded(e, id)) return
		const p = findTouch(e.changedTouches, id)
		if (p && !cancel) move(p.clientX, p.clientY)
		if (id != null) end(cancel)
	}
	// Web 鼠标拖出轨道后继续接收移动和松手。
	function mouseDown(e: MouseEvent) {
		// #ifdef WEB
		if (Date.now() - lastTouch < 700 || e.button !== 0) return
		start(0, e.clientX, e.clientY)
		if (id == null) return
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', mouseCancel)
		// #endif
	}
	// #ifdef WEB
	function mouseMove(e: MouseEvent) { if (id != null) move(e.clientX, e.clientY) }
	function mouseUp(e: MouseEvent) {
		mouseMove(e)
		if (id != null) end(false)
		removeMouse()
	}
	function mouseCancel() {
		if (id != null) end(true)
		removeMouse()
	}
	function removeMouse() {
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', mouseCancel)
	}
	onBeforeUnmount(removeMouse)
	// #endif
	/** UIKit 已完成手势判定，只传递最终选中的端点。 */
	function nativeSelect(checked: boolean) {
		if (!native() || props.disabled || props.readonly || busy.value || Number(checked) === endpoint()) return
		// UIKit 已切换，确认期间保留系统选择；业务拒绝时再同步回已提交的值。
		progress.value = Number(checked)
		requestChange(Number(checked))
	}
	return { progress, thumbStretch: visibleStretch, nativeSelect, busy, touchStart, touchMove, touchEnd, mouseDown }
}
