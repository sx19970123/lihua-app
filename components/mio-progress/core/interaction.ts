import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { animateProgress, PRESS_MS, RESTORE_MS } from '@/shared/mio/track/motion'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { DRAG_SLOP, findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { damp } from '@/utils/mio/damping'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import type { MioProgressProps } from '../types'

/** 触点只控制读数和轨道形变，按下和拉伸期间始终量取静止的触区。 */
export function useProgressInteraction(props: MioProgressProps) {
	const rail = ref<UniElement | null>(null)
	const length = ref(0)
	const finger = ref<number | null>(null)
	const press = ref(0)
	const delta = ref(0)
	const returning = ref(0)
	const shape = createSliderPlayback()
	const recoil = createSliderPlayback()
	const limit = computed(() => Math.min(12, length.value * 0.05))
	const pull = computed(() => {
		// 快速重按时保留上一轮尚未释放的位移，只在剩余行程内施加阻力。
		const rest = Math.max(-limit.value, Math.min(limit.value, returning.value))
		return rest + damp(delta.value, 0.3, limit.value - Math.sign(delta.value) * rest)
	})
	const tension = computed(() => limit.value > 0 ? Math.abs(pull.value) / limit.value : 0)
	let pointer: { id: number | null, startX: number, startY: number, x: number, horizontal: boolean } | null = null
	let left = 0
	let lastTouch = -Infinity
	let hidden = false
	let revision = 0
	let disconnect: (() => void) | null = null

	/** 位置和宽度同帧更新。布局无效时沿用最近一次有效读数。 */
	async function measure() {
		const element = rail.value
		if (!element || hidden) return
		const turn = ++revision
		const box = await readElementRect(element)
		if (turn !== revision || element !== rail.value || !validBox(box)) return
		left = box.left
		length.value = box.width
		if (pointer) finger.value = pointer.x - left
	}

	/** 重新挂接当前触区的尺寸观察，未提供观察器的平台在按下时补测。 */
	function observe() {
		disconnect?.()
		disconnect = null
		if (!rail.value || hidden) return
		disconnect = observeElementSize(rail.value, measure)
		measure()
	}

	/** 松开触点时同时停止窗口跟踪。 */
	function detach() {
		// #ifdef WEB
		if (pointer && pointer.id == null) {
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', reset)
		}
		// #endif
		pointer = null
		finger.value = null
	}

	/** 失焦或关闭按压反馈时直接回到静止外观。 */
	function reset() {
		detach()
		shape.cancel()
		recoil.cancel()
		press.value = delta.value = returning.value = 0
	}

	/** 隐藏和卸载后使在途量测失效。 */
	function cancel() {
		hidden = true
		revision++
		disconnect?.()
		disconnect = null
		reset()
	}

	/** 重新可见时按现有布局恢复观察。 */
	function resume() {
		if (!hidden) return
		hidden = false
		observe()
	}

	/** 按压从当前帧起步，读数先使用已知坐标，再按最新量测修正。 */
	function start(id: number | null, x: number, y: number) {
		if (hidden || !rail.value || props.pressable === false || !Number.isFinite(x) || !Number.isFinite(y)) return false
		pointer = { id, startX: x, startY: y, x, horizontal: false }
		finger.value = length.value ? x - left : null
		animateProgress(shape, press, 1, PRESS_MS)
		measure()
		return true
	}

	/** 松手立即停止推动文字，收起读数和释放拉伸同时开始。 */
	function release() {
		detach()
		animateProgress(shape, press, 0, RESTORE_MS)
		const from = pull.value
		delta.value = 0
		recoil.play(ms => {
			const t = Math.min(1, ms / RESTORE_MS)
			returning.value = from * (1 - t) ** 3
			return !from || t === 1
		})
	}

	/** 按触点起始位置计算读数和拉伸量。 */
	function move(x: number, y: number) {
		if (!pointer || !Number.isFinite(x) || !Number.isFinite(y)) return
		const dx = x - pointer.startX
		const dy = Math.abs(y - pointer.startY)
		// 首次越过阈值时判定方向。横滑折返经过起点时保持展开。
		if (!pointer.horizontal && Math.max(Math.abs(dx), dy) > DRAG_SLOP) {
			if (dy >= Math.abs(dx)) {
				release()
				return
			}
			pointer.horizontal = true
		}
		pointer.x = x
		if (length.value) finger.value = x - left
		delta.value = Math.sign(dx) * Math.max(0, Math.abs(dx) - DRAG_SLOP)
	}

	/** 只跟踪第一根手指，允许系统使用负编号。 */
	function touchStart(event: UniTouchEvent) {
		lastTouch = Date.now()
		if (event.touches.length > 1 || (pointer && pointer.id == null)) return
		const p = event.changedTouches[0] ?? event.touches[0]
		if (!p) return
		// 新单指按下时上一次手势已结束，系统可能复用原编号。
		if (pointer) release()
		start(p.identifier, p.clientX, p.clientY)
	}

	/** App 仅在首指确认横拖后阻止默认滚动。 */
	function touchMove(event: UniTouchEvent) {
		if (pointer?.id == null) return
		// 缺少变化列表时，仅单指事件能确定移动的是当前触点。
		const changed = event.changedTouches
		if (!changed.length && event.touches.length !== 1) return
		const p = findTouch(changed.length ? changed : event.touches, pointer.id)
		if (!p) return
		move(p.clientX, p.clientY)
		// #ifdef APP
		if (pointer?.horizontal) event.preventDefault()
		// #endif
	}

	/** 松手与系统取消使用同一条回位曲线。 */
	function touchEnd(event: UniTouchEvent) {
		lastTouch = Date.now()
		if (pointer?.id == null) return
		if (!event.touches.length || touchHasEnded(event, pointer.id)) release()
	}

	/** 只跟踪鼠标主键，忽略触摸后合成的兼容事件。 */
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (pointer || event.button !== 0 || Date.now() - lastTouch < 700) return
		if (!start(null, event.clientX, event.clientY)) return
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', reset)
		// #endif
	}
	// #ifdef WEB
	/** 离开轨道后继续跟踪鼠标。 */
	function mouseMove(event: MouseEvent) { move(event.clientX, event.clientY) }
	/** 松开主键时释放轨道。 */
	function mouseUp(event: MouseEvent) { if (event.button === 0) release() }
	// #endif

	// 进度连续刷新时，内容相同的内联样式复用上一次布局。
	const rootStyle = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const next = normalizeStyleObject(props.rootStyle)
		if (!previous) return next
		const keys = Object.keys(next)
		return keys.length === Object.keys(previous).length && keys.every(key => next[key] === previous[key])
			? previous : next
	})
	watch(rail, () => {
		reset()
		length.value = 0
		observe()
	}, { flush: 'post' })
	watch([rootStyle, () => props.rootClass], measure, { flush: 'post' })
	watch(() => props.pressable, enabled => { if (enabled === false) reset() })
	onBeforeUnmount(cancel)
	return { rail, length, rootStyle, press, finger, pull, tension, touchStart, touchMove, touchEnd, mouseDown, cancel, resume }
}
