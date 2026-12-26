import { MIO_GAP_XS, MIO_GAP_2XL } from '@/utils/mio/tokens'

// 矮窗口优先收紧上下留白，尽量留出竖排双按钮和两行可滚动内容。
const compactHeight = 224

/** 将物理屏幕中点换算到固定层，避开上下栏，空间不足时保留至少一半可用高度。 */
export function fitModalHeight(height: number, screenHeight: number, origin: number, topInset: number, bottomInset: number) {
	const center = screenHeight > 0 ? screenHeight / 2 - origin : height / 2
	const half = Math.min(center - topInset, height - center - bottomInset)
	const gutter = Math.max(MIO_GAP_XS, Math.min(MIO_GAP_2XL, half - compactHeight / 2))
	const top = topInset + gutter
	const bottom = bottomInset + gutter
	const available = height - top - bottom
	if (available <= 0) return { top, bottom, maxHeight: 0 }
	const offset = center - (top + available / 2)
	const shift = Math.max(-available / 4, Math.min(offset, available / 4))
	return {
		top: top + 2 * Math.max(0, shift),
		bottom: bottom + 2 * Math.max(0, -shift),
		maxHeight: available - 2 * Math.abs(shift)
	}
}
