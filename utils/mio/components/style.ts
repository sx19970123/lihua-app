import { normalizeStyle } from 'vue'
import type { StyleValue } from 'vue'

// #ifdef APP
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

// 读取已归一化的外壳底色，兼容字符串样式与对象样式的键名。
export function surfaceBackground(style?: Record<string, string | number>): string | undefined {
	const image = style?.backgroundImage ?? style?.['background-image']
	if (typeof image === 'string' && image.trim().toLowerCase().startsWith('linear-gradient(')) return image
	const value = style?.backgroundColor ?? style?.['background-color'] ?? style?.background
	return typeof value === 'string' ? value : undefined
}
