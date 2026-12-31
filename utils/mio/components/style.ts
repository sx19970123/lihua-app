import { computed, normalizeStyle } from 'vue'
import type { StyleValue } from 'vue'

// #ifdef APP
import { ref, type ComputedRef, type Ref } from 'vue'

/** App 反馈层无法用 inherit 继承圆角。只复制外壳轮廓，让内容可以越过外壳回弹。 */
export function useSurfaceRadius(props: { rootClass?: string }, shell: Ref<UniElement | null>,
	resolvedRootStyle: ComputedRef<Record<string, string | number>>) {
	const classRadius = ref('')

	/** 有行内圆角时直接复用，不必回读原生节点。 */
	function needsClassRadius() {
		if (!props.rootClass) return false
		const style = resolvedRootStyle.value
		return style.borderRadius == null && style['border-radius'] == null
	}

	/** 由调用方在需要绘制反馈或封面时读取外部类的圆角。 */
	function readRadius() {
		if (!needsClassRadius()) return
		try {
			classRadius.value = shell.value?.style.getPropertyValue('border-radius') ?? ''
		} catch {
			classRadius.value = ''
		}
	}

	const feedbackStyle = computed(() => {
		const corners: Record<string, string | number> = {}
		if (needsClassRadius() && classRadius.value) corners.borderRadius = classRadius.value
		const style = resolvedRootStyle.value
		for (const key of Object.keys(style)) {
			if (key.startsWith('border') && key.toLowerCase().endsWith('radius')) corners[key] = style[key]
		}
		return corners
	})
	return { feedbackStyle, needsClassRadius, readRadius }
}

/** 原生布局分别取整两端坐标。把半像素对齐到最近的物理像素，避免顶线和底线粗细不同。 */
export function hairlineSize(): string | undefined {
	const ratio = uni.getWindowInfo?.()?.pixelRatio ?? 0
	return ratio > 0 && Number.isFinite(ratio) ? Math.max(1, Math.round(0.5 * ratio)) / ratio + 'px' : undefined
}
// #endif

// 将字符串、对象或数组形式的样式归一化为可绑定的对象。
export function normalizeStyleObject(style: StyleValue): Record<string, string | number> {
	const normalized = normalizeStyle([style])
	return typeof normalized === 'object' ? normalized : {}
}

/** 外壳样式参与量测时按归一化后的内容监听，父级重建同值样式不重复读取布局。 */
export function useMeasuredRootStyle(props: { rootStyle?: StyleValue }) {
	return computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const next = normalizeStyleObject(props.rootStyle)
		if (!previous) return next
		const keys = Object.keys(next)
		return keys.length === Object.keys(previous).length && keys.every(key => next[key] === previous[key])
			? previous : next
	})
}

// 读取已归一化的外壳底色，兼容字符串样式与对象样式的键名。
export function surfaceBackground(style?: Record<string, string | number>): string | undefined {
	const image = style?.backgroundImage ?? style?.['background-image']
	if (typeof image === 'string' && image.trim().toLowerCase().startsWith('linear-gradient(')) return image
	const value = style?.backgroundColor ?? style?.['background-color'] ?? style?.background
	return typeof value === 'string' ? value : undefined
}
