import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useMioTheme } from '../theme'
import { MIO_HOVER_STAY_MS } from '../tokens'
import { prefersLightFeedback } from './color'
// #ifdef APP-ANDROID
import { shallowRef } from 'vue'
import { resolveRippleColor } from './color'
import { createRippleWaves, findRippleLayer, pressNativeRipple, releaseNativeRipple } from './ripple'
// #endif
import type { RippleWave } from './ripple'
import { DRAG_SLOP, findTouch, touchHasEnded } from './touch'

type PressType = 'row' | 'block' | 'surface' | 'inset' | 'text'

type PressFeedbackOptions = {
	/** surface 用于自己绘制普通按压态的有底色控件。省略 type 时只跟踪手势。 */
	type?: PressType
	/** 只关闭按压反馈，点击事件由组件自行处理。 */
	disabled?: () => boolean
	/** 行带有自定义底色时把反馈绘制到独立层，避免改写宿主样式。 */
	overlay?: () => boolean
	/** 已经渲染的底色或渐变。省略时采用当前主题的默认波纹。 */
	background?: () => string | undefined
	/** 特殊场景覆盖波纹颜色或透明度。 */
	color?: string
	opacity?: number
	/** 有 mio-ripple 绘制层时，原生不可用可继续播放自绘波纹。 */
	waves?: boolean
	/** 自定义按压类，原生 hover 和行底色共用。 */
	hoverClass?: () => string
	/** 原生波纹和底色共用同一轮按压的开始与结束。 */
	onFeedback?: (phase: 'start' | 'end' | 'cancel') => void
	/** 有波纹的触区默认只响应单指。 */
	singleTouch?: boolean
	/** 每个轴允许的触点偏移（px），默认沿用拖动阈值。 */
	movementTolerance?: number
}

let nextLayerGroup = 0

/** 与 press.scss 的四档按压类对应。 */
function pressClassName(type: PressType, dark: boolean): string {
	if (type === 'row') return dark ? 'mio-pressed-row-dark' : 'mio-pressed-row'
	if (type === 'block') return dark ? 'mio-pressed-block-dark' : 'mio-pressed-block'
	if (type === 'inset') return dark ? 'mio-pressed-inset-dark' : 'mio-pressed-inset'
	return type === 'text' ? 'mio-pressed-text' : ''
}

// 管理单个触区的按压，或多行列表中当前按下的触区。
export function usePressFeedback(options: PressFeedbackOptions = {}) {
	const type = options.type
	const surface = type === 'row' || type === 'block' || type === 'surface'
	const singleTouch = options.singleTouch ?? surface
	// #ifdef APP-ANDROID
	const theme = type != null && type !== 'text' ? useMioTheme() : null
	// #endif
	// #ifndef APP-ANDROID
	const theme = type === 'row' || type === 'block' || type === 'inset' ? useMioTheme() : null
	// #endif
	const pressed = ref(false)
	const suppressed = ref(false)
	const tolerance = options.movementTolerance ?? DRAG_SLOP
	const disabled = computed(() => options.disabled?.() === true)
	const hoverClass = computed(() => {
		// Web 行由触点和指针统一驱动，避免切换 hover 时恢复上次的高亮。
		// #ifdef APP-ANDROID || WEB
		return 'none'
		// #endif
		// #ifndef APP-ANDROID || WEB
		if (disabled.value || options.overlay?.()) return 'none'
		return options.hoverClass?.() ?? (type === 'row' ? pressClassName(type, theme?.isDark === true) : 'none')
		// #endif
	})
	// 原生 hover 用抑制类取消，自绘行和卡片由当前按压状态决定底色。
	const pressedClass = computed(() => {
		if (type == null || disabled.value) return ''
		const overlay = type === 'row' && options.overlay?.()
		// #ifndef APP-ANDROID || WEB
		if (type === 'row' && !overlay) return suppressed.value ? 'mio-pressed-none' : ''
		// #endif
		if (!pressed.value) return ''
		if (type === 'row' && options.hoverClass) return options.hoverClass()
		const dark = theme?.isDark === true
		// 普通行在独立层上也沿用行色，带底色的行按可见表面选色。
		const background = type === 'block' || overlay ? options.background?.() : undefined
		if (type === 'block' || background) return pressClassName('block', prefersLightFeedback(dark, background))
		return pressClassName(type, dark)
	})
	let prefix = ''
	let touchId: number | null = null
	let startX = 0
	let startY = 0
	// #ifdef APP-ANDROID
	const waves = options.waves ? ref<RippleWave[]>([]) : null
	const rippleEl = surface ? shallowRef<UniElement | null>(null) : null
	let wave: ReturnType<typeof createRippleWaves> | null = null
	let rippleLayer: UniElement | null = null
	// #endif
	// #ifndef APP-ANDROID
	const waves = null
	const rippleEl = null
	// #endif

	// 只有多触区实例需要生成稳定 ID。
	function layerId(key: string): string {
		if (!prefix) prefix = 'mio-drawable-ripple-' + (++nextLayerGroup) + '-'
		return prefix + key
	}

	// 停止底色反馈或波纹。正常松手时让已有波纹淡出。
	function stopFeedback(cancelled: boolean) {
		pressed.value = false
		options.onFeedback?.(cancelled ? 'cancel' : 'end')
		// #ifdef APP-ANDROID
		const layer = rippleLayer
		rippleLayer = null
		if (layer != null) releaseNativeRipple(layer, cancelled)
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

	// #ifdef APP-ANDROID
	// 单触区直接绑定 rippleEl，多触区只查一次命中节点。原生成功时不创建自绘队列。
	function startRipple(touch: UniTouch, key?: string, background?: string): boolean {
		const ink = resolveRippleColor(theme?.isDark === true, background ?? options.background?.(), options.color, options.opacity)
		if (ink.opacity === 0) return true
		const id = key == null ? undefined : layerId(key)
		const layer = id == null ? rippleEl?.value : findRippleLayer(id)
		if (layer == null) return false
		if (pressNativeRipple(layer, touch, ink)) {
			rippleLayer = layer
			return true
		}
		if (waves == null) return false
		if (wave == null) wave = createRippleWaves(waves)
		return wave.start(touch, layer, ink, id)
	}

	function clearWaves(id?: string) {
		wave?.clear(id)
	}
	// #endif

	// 多触区传入 layerId 对应的键。文字子操作传 false，只追踪手势。
	function start(event: UniTouchEvent, key?: string | false, background?: string): boolean {
		if (disabled.value) return false
		if (singleTouch && event.touches.length !== 1) {
			cancel()
			suppressed.value = true
			return false
		}
		const touch = event.changedTouches[0] ?? event.touches[0]
		if (touch == null) return false
		if (touchId != null) {
			// 旧触区被移除时可能收不到 touchend。下一次单指按下可复用同一个触点编号。
			if (!singleTouch) return false
			cancel()
		}
		touchId = touch.identifier
		startX = touch.screenX ?? touch.clientX
		startY = touch.screenY ?? touch.clientY
		suppressed.value = false
		options.onFeedback?.('start')
		// #ifdef APP-ANDROID
		if (surface && key !== false && startRipple(touch, key, background)) return true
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
		if ((singleTouch && (event.touches.length !== 1 || touch == null))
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

	// 更换整个表面时连同之前松手后尚在淡出的自绘波纹一起清理。
	function reset() {
		cancel()
		// #ifdef APP-ANDROID
		clearWaves()
		// #endif
	}

	if (options.disabled) watch(disabled, value => {
		if (value) reset()
	})
	if (surface && theme) watch(() => theme.isDark, reset)
	onBeforeUnmount(reset)

	return {
		start, move, end, cancel, cancelTouch, reset, pressed, suppressed, pressedClass,
		hoverClass, hoverStayTime: MIO_HOVER_STAY_MS, rippleEl, layerId, waves,
		// #ifdef APP-ANDROID
		clearWaves
		// #endif
	}
}
