import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { findTouch, touchHasEnded } from '@/utils/components/touch'
import type { SwitchProps, SwitchValue } from './types'

/** 管理单指拖动、吸附动画及异步提交，外部改值或锁定可接管在途操作。 */
export function useSwitchInteraction(props: SwitchProps, native: () => boolean, travel: () => number,
	measure: () => void, emitValue: (value: SwitchValue) => void) {
	const off = () => props.uncheckedValue ?? false
	const on = () => props.checkedValue ?? true
	const value = ref<SwitchValue>(props.modelValue ?? off())
	const endpoint = () => value.value === on() ? 1 : 0
	const progress = ref(endpoint())
	const pending = ref(false)
	const busy = computed(() => pending.value || props.loading === true)
	let revision = 0
	let timer: ReturnType<typeof setTimeout> | null = null
	let id: number | null = null
	let startX = 0, startY = 0, origin = 0
	let horizontal = false
	let settling = false
	let lastTouch = -Infinity

	/** 清除未完成的手势、定时器和确认回调。 */
	function reset() {
		revision++
		if (timer != null) clearTimeout(timer)
		timer = null
		id = null
		settling = false
		pending.value = false
		progress.value = endpoint()
	}
	watch(() => [props.modelValue, props.checkedValue, props.uncheckedValue], (next, prev) => {
		if (next[0] === value.value && next[1] === prev[1] && next[2] === prev[2]) return
		value.value = props.modelValue ?? off()
		reset()
	})
	watch(() => !!(props.disabled || props.readonly || props.loading), locked => { if (locked) reset() })
	watch(native, reset, { flush: 'sync' })
	onBeforeUnmount(reset)

	/** 按当前渲染模式定位目标端，业务确认失败时回位。 */
	function settle(target: number, submit: boolean) {
		id = null
		settling = true
		const turn = ++revision
		const next = target === 1 ? on() : off()
		let arrived = false
		let decision: boolean | null = true
		const finish = () => {
			if (turn !== revision || !arrived || decision == null) return
			pending.value = false
			if (!decision) {
				settle(endpoint(), false)
				return
			}
			if (submit && next !== value.value) {
				value.value = next
				emitValue(next)
			}
			settling = false
		}
		if (submit && target !== endpoint() && props.beforeChange) {
			try {
				const result = props.beforeChange(next, value.value)
				if (typeof result === 'boolean') decision = result
				else {
					pending.value = true
					decision = null
					Promise.resolve(result).then(ok => { decision = ok === true }, () => { decision = false }).then(finish)
				}
			} catch { decision = false }
		}
		// 普通切换在松手时提交；下一次轻点可以接管尚未结束的位移动画。
		if (submit && !props.beforeChange && next !== value.value) {
			value.value = next
			emitValue(next)
		}
		if (native()) {
			progress.value = target
			arrived = true
			finish()
			return
		}
		const from = progress.value
		const duration = Math.round(180 * Math.abs(target - from))
		const slide = () => {
			const started = Date.now()
			const frame = () => {
				if (revision !== turn) return
				const t = duration === 0 ? 1 : Math.min(1, (Date.now() - started) / duration)
				progress.value = from + (target - from) * (1 - Math.pow(1 - t, 3))
				if (t < 1) {
					timer = setTimeout(frame, 16)
					return
				}
				timer = null
				arrived = true
				finish()
			}
			frame()
		}
		slide()
	}

	/** 在当前位置开始跟踪，拖动阈值以内保留轻点语义。 */
	function start(key: number, x: number, y: number) {
		if (id != null || props.disabled || props.readonly || busy.value) return
		if (settling) {
			if (props.beforeChange) return
			revision++
			if (timer != null) clearTimeout(timer)
			timer = null
			settling = false
		}
		measure()
		id = key
		startX = x
		startY = y
		origin = progress.value
		horizontal = false
	}
	/** 判定横纵方向后按实际行程换算位置。 */
	function move(x: number, y: number) {
		const dx = x - startX
		const dy = y - startY
		if (!horizontal) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return
			if (Math.abs(dy) >= Math.abs(dx)) { reset(); return }
			horizontal = true
		}
		progress.value = Math.min(1, Math.max(0, origin + dx / Math.max(1, travel())))
	}
	/** 按松手位置提交一次，取消时吸附回已确认端。 */
	function end(cancel: boolean) {
		const target = horizontal ? Number(progress.value >= 0.5) : 1 - endpoint()
		settle(cancel ? endpoint() : target, !cancel)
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
		settle(Number(checked), true)
	}
	return { progress, nativeSelect, busy, touchStart, touchMove, touchEnd, mouseDown }
}
