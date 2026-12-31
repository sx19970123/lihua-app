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

/** 只读文本与交互行共用分隔线颜色，透明底按当前表面选色。 */
export function rowLineColor(dark: boolean, background?: string) {
	if (!background) return dark ? 'mio-row-solid-dark' : 'mio-row-solid'
	return prefersLightFeedback(dark, background) ? 'mio-row-tint-dark' : 'mio-row-tint'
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
	const theme = useMioTheme()
	const hover = () => options.hover?.() !== false
	const tint = computed(() => !!dividerSide && !!background?.())
	const lineColor = computed(() => dividerSide ? rowLineColor(theme.isDark, background?.()) : '')
	const overlay = computed(() => {
		if (!hover()) return false
		// App 分组行只裁剪反馈层，内容和控件可以越出行边界。
		// #ifdef APP
		if (dividerSide) return true
		// #endif
		return dividerSide === 'bottom' || tint.value || options.overlay?.() === true
	})
	const press = usePressFeedback({
		// 行的禁用在下方同步处理，触摸、鼠标和波纹一次清理。
		type: 'row', waves: options.waves, background,
		overlay: () => overlay.value,
		hoverClass: dividerSide && (() => lineColor.value),
		onFeedback: track && (phase => track(phase === 'start' ? reset : undefined))
	})
	const hoverClass = computed(() => hover() && !disabled() ? press.hoverClass.value : 'none')
	const pressedClass = computed(() => hover() && !disabled() ? press.pressedClass.value : '')
	const overlayClass = computed(() => {
		const color = pressedClass.value
		if (!color || !dividerSide || !overlay.value) return color
		// 半透明线不能重复着色。实底与线同色，重叠后仍是一种颜色。
		if (tint.value) {
			if (ownLine?.() === false) return color
			return [color, top ? 'mio-row-inset-top' : 'mio-row-inset-bottom']
		}
		return top || options.hasTopDivider?.() === false ? color : [color, 'mio-row-extend-top']
	})
	let locked = false

	/** 复用或禁用前同时中断正在淡出的波纹。 */
	function reset() {
		// #ifdef WEB
		cancelPointer()
		// #endif
		press.reset()
	}
	// 任一反馈条件变化就中断旧触点。禁用期间已清空，重新启用时无需再取消。
	watch([disabled, hover, () => options.essential?.()], (_, [wasDisabled]) => {
		if (!wasDisabled) reset()
	}, { flush: 'sync' })

	/** 清掉旧行的反馈类，回收中途取消的点击仍须等下一次按下才可提交。 */
	function reuse() {
		reset()
		locked = locked || press.suppressed.value
		press.suppressed.value = false
	}

	/** 关闭反馈只影响绘制，禁用时开始的操作在松手前解锁也不能生效。 */
	function start(event: UniTouchEvent, key?: string) {
		locked = disabled()
		if (locked) return false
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
		press.pressed.value = hover()
		track?.(reset)
		return true
	}, cancelled => {
		if (cancelled) press.suppressed.value = true
		press.pressed.value = false
		track?.()
	})
	// #endif

	return {
		...press, start, canClick, reset, reuse, lineColor, overlay, hoverClass, pressedClass, overlayClass,
		// #ifdef WEB
		pointerDown, pointerChange
		// #endif
	}
}
