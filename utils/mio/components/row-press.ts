import { computed, watch, type StyleValue } from 'vue'
import { useMioTheme } from '../theme'
import { prefersLightFeedback } from './color'
import { usePressFeedback } from './press-feedback'
import { normalizeStyleObject } from './style'
// #ifdef APP
import { hairlineSize } from './style'
// #endif
// #ifdef WEB
import { usePointerPress } from './pointer-press'
// #endif

/** 原生布局按两端坐标分别取整。同一容器先将半像素对齐到物理像素，避免顶线和底线一粗一细。 */
export function useRowSurfaceStyle(style: () => StyleValue) {
	// #ifdef APP
	const size = hairlineSize()
	// #endif
	return computed(() => {
		const result = normalizeStyleObject(style())
		// #ifdef APP
		if (size) result['--mio-hairline-size'] = size
		// #endif
		return result
	})
}

interface RowPressOptions {
	/** 分组行的线位于本行哪一侧。省略时沿用普通 row 反馈。 */
	dividerSide?: 'top' | 'bottom'
	/** 组件只描述已知的可见边界。未指定时按连续行处理。 */
	hasTopDivider?: () => boolean
	hasBottomDivider?: () => boolean
	background?: () => string | undefined
	overlay?: () => boolean
	disabled: () => boolean
	hover?: () => boolean
	essential?: () => boolean
	waves?: boolean
	/** 行被虚拟列表复用前，交给容器取消未结束的按压。 */
	track?: (cancel?: () => void) => void
}

/** 单行或整组共用一次按压。只移动内容下方的底色层，触区和 Android 波纹保持原尺寸。 */
export function useRowPress(options: RowPressOptions) {
	const { dividerSide, disabled, background, track } = options
	const top = dividerSide === 'top'
	const ownLine = top ? options.hasTopDivider : options.hasBottomDivider
	const adjacentLine = top ? options.hasBottomDivider : options.hasTopDivider
	const theme = useMioTheme()
	const hover = () => options.hover?.() !== false
	const tint = computed(() => !!dividerSide && !!background?.())
	const lineColor = computed(() => {
		if (!dividerSide) return ''
		if (!tint.value) return theme.isDark ? 'mio-row-solid-dark' : 'mio-row-solid'
		return prefersLightFeedback(theme.isDark, background?.()) ? 'mio-row-tint-dark' : 'mio-row-tint'
	})
	const overlay = computed(() => {
		if (!hover()) return false
		// App 原生 hover 只能填充触区。Web 和微信的顶线行可由伪元素延伸底边。
		// #ifdef APP
		if (dividerSide) return true
		// #endif
		return dividerSide === 'bottom' || tint.value || options.overlay?.() === true
	})
	const press = usePressFeedback({
		type: 'row', waves: options.waves, disabled, background,
		overlay: () => overlay.value,
		hoverClass: dividerSide && (() => lineColor.value),
		onFeedback: track && (phase => track(phase === 'start' ? reset : undefined))
	})
	const hoverClass = computed(() => hover() ? press.hoverClass.value : 'none')
	const nativeExtension = computed(() => top && hoverClass.value !== 'none' && adjacentLine?.() !== false)
	const pressedClass = computed(() => {
		if (!hover()) return ''
		// 原生 hover 沿用滚动抑制类。独立层直接复用线色，波纹启动时 pressed 保持为 false。
		if (!dividerSide || !overlay.value) return press.pressedClass.value
		return press.pressed.value && !disabled() ? lineColor.value : ''
	})
	const overlayClass = computed(() => {
		const color = pressedClass.value
		if (!color || !dividerSide || !overlay.value) return color
		// 半透明线不能重复着色。实底与线同色，重叠后仍是一种颜色。
		if (tint.value) {
			if (ownLine?.() === false) return color
			return [color, top ? 'mio-row-inset-top' : 'mio-row-inset-bottom']
		}
		if (adjacentLine?.() === false) return color
		return [color, top ? 'mio-row-extend-bottom' : 'mio-row-extend-top']
	})
	let locked = false

	/** 复用或禁用前同时中断正在淡出的波纹。 */
	function reset() {
		// #ifdef WEB
		cancelPointer()
		// #endif
		press.cancel()
		// #ifdef APP-ANDROID
		press.clearWaves()
		// #endif
	}
	watch(disabled, value => {
		if (value) reset()
	}, { flush: 'sync' })
	if (options.essential || options.hover) watch([() => options.essential?.(), hover], reset)

	/** 清掉旧行的反馈类，回收中途取消的点击仍须等下一次按下才可提交。 */
	function reuse() {
		reset()
		locked = locked || press.suppressed.value
		press.suppressed.value = false
	}

	/** 关闭反馈只影响绘制，禁用时开始的操作在松手前解锁也不能生效。 */
	function start(event: UniTouchEvent, key?: string) {
		locked = disabled()
		const accepted = press.start(event, !hover() || options.essential?.() ? false : key)
		return accepted && hover()
	}

	/** 行操作在 click 阶段提交，触摸阶段只负责判断是否取消。 */
	function canClick() {
		return !disabled() && !locked && !press.suppressed.value
	}

	// #ifdef WEB
	const { pointerDown, pointerChange, cancelPointer } = usePointerPress(() => {
		locked = disabled()
		press.suppressed.value = false
		if (locked) return false
		// 自绘层禁用了原生 hover-class，鼠标与笔也要显式驱动它。
		press.pressed.value = overlay.value
		track?.(reset)
		return true
	}, cancelled => {
		if (cancelled) locked = true
		press.pressed.value = false
		track?.()
	})
	// #endif

	return {
		...press, start, canClick, reset, reuse, lineColor, nativeExtension, overlay, hoverClass, pressedClass, overlayClass,
		// #ifdef WEB
		pointerDown, pointerChange
		// #endif
	}
}
