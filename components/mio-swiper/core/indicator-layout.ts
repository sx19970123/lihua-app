import { MIO_GAP_MD, MIO_HIT_SIZE, MIO_LEADING_2XS, MIO_TEXT_2XS } from '@/utils/mio/tokens'
import type { MioSwiperIndicator, MioSwiperIndicatorPosition } from '../types'

export const numberStyle = { fontSize: MIO_TEXT_2XS + 'px', lineHeight: MIO_LEADING_2XS + 'px', color: '#ffffff' }

/** 只分配可见刻度。两端多出的各一格用于滑入，窗口移动时不用增删节点。 */
export function indicatorLayout(width: number, height: number, count: number,
	mode: MioSwiperIndicator, side?: MioSwiperIndicatorPosition) {
	const vertical = side === 'left' || side === 'right'
	const line = mode === 'line'
	const length = line ? 16 : 6
	const thickness = line ? 3 : 6
	const step = length + 6
	const room = vertical ? height : width
	const capacity = Math.floor((room - 32) / step)
	const cells = mode === 'number' ? 0 : count <= Math.min(capacity, 12) ? count : capacity >= 7 ? 7 : capacity >= 5 ? 5 : 0
	const windowed = cells > 0 && cells < count
	const inset = MIO_GAP_MD
	const distance = cells * step
	const thicknessPx = thickness + 10
	const digits = String(count).length
	const numericWidth = 30 + digits * 15
	const w = cells ? (vertical ? thicknessPx : distance + 12) : numericWidth
	const h = cells ? (vertical ? distance + 12 : thicknessPx) : MIO_LEADING_2XS + 6
	const span = vertical ? h : w
	// 先给按压放大预留至多一半的边距，避免窄窗口里拉长的背景被裁切。
	const margin = cells ? (room - span) / 2 : inset
	const pressGrowth = Math.min(.07, margin / span)
	const pullLimit = Math.min(14, span * .25, (margin - span * pressGrowth / 2) / (1 + pressGrowth))
	const hitWidth = Math.min(width, Math.max(MIO_HIT_SIZE, w + 8))
	const hitHeight = Math.min(height, Math.max(MIO_HIT_SIZE, h + 8))
	const x = side === 'left' ? inset + w / 2 : side === 'right' || (!side && !cells) ? width - inset - w / 2 : width / 2
	const y = side === 'top' ? inset + h / 2 : vertical ? height / 2 : height - inset - h / 2
	const dock = {
		width: hitWidth + 'px', height: hitHeight + 'px',
		left: Math.max(0, Math.min(width - hitWidth, x - hitWidth / 2)) + 'px',
		top: Math.max(0, Math.min(height - hitHeight, y - hitHeight / 2)) + 'px'
	}
	const along = (main: number, cross: number) => ({
		width: (vertical ? cross : main) + 'px', height: (vertical ? main : cross) + 'px'
	})
	// 中间区域的短轨道也能在一屏内从第一页拖到末页。
	const pitch = Math.min(cells ? step : 26, Math.max(1, room * .44) / Math.max(1, count - 1))
	return {
		dock, vertical, count, step, cells, line, windowed, length, thickness, pitch, span, pressGrowth, pullLimit,
		extent: along(distance + 12, thicknessPx), viewport: along(distance, thickness),
		strip: along(distance + (windowed ? step * 2 : 0), thickness),
		marker: along(length, thickness), cap: along(thickness, thickness),
		guide: { ...along(length, thickness), left: vertical ? '0px' : '3px', top: vertical ? '3px' : '0px' },
		end: { ...along(thickness, thickness), left: vertical ? '0px' : (length - thickness) / 2 + 'px',
			top: vertical ? (length - thickness) / 2 + 'px' : '0px' },
		numberFits: numericWidth <= width, visible: width > 0 && height > 0 && count > 1
	}
}

export type IndicatorLayout = ReturnType<typeof indicatorLayout>

/** 选中项在中间移动窗口，靠近首尾时高亮才移至两端。 */
export function markIndex(layout: IndicatorLayout, index: number) {
	const half = Math.floor(layout.cells / 2)
	return layout.windowed ? index - Math.min(layout.count - layout.cells, Math.max(0, index - half)) : index
}
