import { computed, onBeforeUnmount, ref, watch } from 'vue'
// #ifdef APP-ANDROID
import { useRipple } from './ripple'
import { pressNativeRipple, releaseNativeRipple } from './ripple'
// #endif
import type { RippleTarget, RippleWave } from './ripple'
import { DRAG_SLOP, findTouch, touchHasEnded } from './touch'

type PressFeedbackOptions = {
	blocked?: () => boolean
	hoverClass?: () => string
	singleTouch?: boolean
	/** 每个轴允许的触点偏移（px），默认沿用拖动阈值。 */
	movementTolerance?: number
	waveElement?: (target: RippleTarget) => UniElement | null
}

let nextLayerGroup = 0

// 管理单个触区的按压，或多行列表中当前按下的触区。
export function usePressFeedback(options: PressFeedbackOptions = {}) {
	const pressed = ref(false)
	const suppressed = ref(false)
	const tolerance = options.movementTolerance ?? DRAG_SLOP
	const blocked = computed(() => options.blocked?.() === true)
	const hoverClass = computed(() => {
		// #ifdef APP-ANDROID
		return 'none'
		// #endif
		// #ifndef APP-ANDROID
		return blocked.value ? 'none' : options.hoverClass?.() ?? 'none'
		// #endif
	})
	const prefix = 'mio-drawable-ripple-' + (++nextLayerGroup) + '-'
	let touchId: number | null = null
	let startX = 0
	let startY = 0
	// #ifdef APP-ANDROID
	const wave = options.waveElement != null ? useRipple() : null
	const waves = wave?.waves ?? ref<RippleWave[]>([])
	let rippleLayer: UniElement | null = null
	// #endif
	// #ifndef APP-ANDROID
	const waves = ref<RippleWave[]>([])
	// #endif

	// 生成同一组件实例内各波纹节点的稳定 ID。
	function layerId(key: string): string {
		return prefix + key
	}

	// 停止底色反馈或波纹。正常松手时让已有波纹淡出。
	function stopFeedback(cancelled: boolean) {
		pressed.value = false
		// #ifdef APP-ANDROID
		const layer = rippleLayer
		rippleLayer = null
		if (layer != null) releaseNativeRipple(layer)
		if (cancelled) wave?.cancel()
		else wave?.end()
		// #endif
	}

	// 取消当前触点，保留抑制状态直到下一次按下。
	function cancel() {
		if (touchId != null) suppressed.value = true
		touchId = null
		stopFeedback(true)
	}

	// 开始反馈。Android 有波纹目标时优先绘制，其余路径交给 hover 或 pressed。
	function start(event: UniTouchEvent, rippleTarget?: () => RippleTarget): boolean {
		if (blocked.value) return false
		if (options.singleTouch && event.touches.length !== 1) {
			cancel()
			suppressed.value = true
			return false
		}
		if (touchId != null) return false
		const touch = event.changedTouches[0] ?? event.touches[0]
		if (touch == null) return false
		touchId = touch.identifier
		startX = touch.screenX ?? touch.clientX
		startY = touch.screenY ?? touch.clientY
		suppressed.value = false
		// #ifdef APP-ANDROID
		const target = rippleTarget?.()
		if (target != null) {
			rippleLayer = pressNativeRipple(target, touch)
			if (rippleLayer != null) return true
			if (wave?.start(touch, options.waveElement?.(target) ?? null, target.color, false, target.id)) return true
		}
		// #endif
		pressed.value = true
		return true
	}

	/** 移动和松开共用同一坐标系与容差。 */
	function moved(touch: UniTouch): boolean {
		return Math.abs((touch.screenX ?? touch.clientX) - startX) > tolerance
			|| Math.abs((touch.screenY ?? touch.clientY) - startY) > tolerance
	}

	// 任一轴移动超过容差时停止反馈，保持触点身份到松手。
	function move(event: UniTouchEvent) {
		if (touchId == null || suppressed.value) return
		const touch = findTouch(event.changedTouches, touchId) ?? findTouch(event.touches, touchId)
		if ((options.singleTouch && (event.touches.length !== 1 || touch == null))
			|| (touch != null && moved(touch))) {
			suppressed.value = true
			stopFeedback(true)
		}
	}

	// 当前触点松手时结束，忽略其他触点的结束事件。
	function end(event: UniTouchEvent) {
		if (touchId == null || !touchHasEnded(event, touchId)) return
		// 浏览器可能省略短距离滑动的 touchmove，最后一个位置仍在 touchend 中。
		const last = findTouch(event.changedTouches, touchId)
		if (last != null && moved(last)) return cancel()
		touchId = null
		stopFeedback(false)
	}

	// 系统取消当前触点时立即移除反馈。
	function cancelTouch(event: UniTouchEvent) {
		if (touchId != null && touchHasEnded(event, touchId)) cancel()
	}

	watch(blocked, (value) => {
		if (value) cancel()
	})
	onBeforeUnmount(cancel)

	return {
		start, move, end, cancel, cancelTouch, pressed, suppressed, hoverClass, layerId, waves,
		// #ifdef APP-ANDROID
		clearWaves: wave?.clearLayer
		// #endif
	}
}
