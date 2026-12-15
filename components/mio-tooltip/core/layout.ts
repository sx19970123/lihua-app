import { validBox } from '@/utils/mio/components/measure'
import type { ElementBox } from '@/utils/mio/components/measure'
import { MIO_GAP_SM, MIO_RADIUS_MD } from '@/utils/mio/tokens'
import type { TooltipPlacement } from '../types'

export type TooltipLayout = {
	placement: TooltipPlacement
	/** 包含可见箭头的视口外接矩形。 */
	rect: ElementBox
	/** 不含箭头的气泡外壳，坐标同 rect。 */
	body: ElementBox
	/** 箭头中心相对于外壳左边或上边的距离。 */
	arrowCenter: number | null
}

// 字形方框与 .mio-tooltip-tip 的行盒同大，其余尺寸按 assets/arrow.ttf 的轮廓标定。
export const TOOLTIP_ARROW_BOX = 16
const TOOLTIP_ARROW_HEIGHT = 6
export const TOOLTIP_FLAT_HALF_WIDTH = 6
const curvedHalfWidth = 7.25
const arrowDepth = 3

// 自定义外壳可能是正圆或胶囊。按最大圆角计算侧角所在截面的弦长，留出抗锯齿余量。
function arrowMargin(width: number, height: number, custom: boolean) {
	const radius = Math.min(width, height) / 2
	const depth = Math.min(radius, arrowDepth - 0.5)
	const edge = custom ? radius - Math.sqrt(depth * (2 * radius - depth)) : 0
	return Math.max(MIO_RADIUS_MD + TOOLTIP_FLAT_HALF_WIDTH, edge + curvedHalfWidth)
}

const opposite: Record<TooltipPlacement, TooltipPlacement> = {
	top: 'bottom', bottom: 'top', left: 'right', right: 'left'
}

/** 气泡沿锚点中心连续移动，只在碰到区域边缘时限制偏移。 */
function centered(start: number, length: number, center: number, size: number) {
	return Math.max(start, Math.min(center - size / 2, start + length - size))
}

/** 在已扣除安全边距的区域内放置气泡，跟随时优先保留仍能完整显示的方向。 */
export function placeTooltip(area: ElementBox, anchor: ElementBox, size: { width: number, height: number },
	preferred: TooltipPlacement, offset: number, arrow: boolean, previous?: TooltipPlacement, customSurface = false): TooltipLayout | null {
	const { width, height } = size
	if (!validBox(area) || !validBox(anchor) || !(width > 0 && width <= area.width && height > 0 && height <= area.height)) return null
	const right = area.left + area.width
	const bottom = area.top + area.height
	const endX = anchor.left + anchor.width
	const endY = anchor.top + anchor.height
	if (anchor.left >= right || anchor.top >= bottom || endX <= area.left || endY <= area.top) return null

	const gap = Number.isFinite(offset) ? Math.max(0, offset) : MIO_GAP_SM
	const room = { top: anchor.top - area.top, bottom: bottom - endY, left: anchor.left - area.left, right: right - endX }
	const order: TooltipPlacement[] = [preferred, opposite[preferred]]
	const cross: TooltipPlacement = preferred === 'top' || preferred === 'bottom'
		? (room.left > room.right ? 'left' : 'right')
		: (room.top > room.bottom ? 'top' : 'bottom')
	order.push(cross, opposite[cross])
	if (previous != null && previous !== preferred) order.unshift(previous)

	const arrowInset = arrowMargin(width, height, customSurface)
	const midX = anchor.left + anchor.width / 2
	const midY = anchor.top + anchor.height / 2
	const x = centered(area.left, area.width, midX, width)
	const y = centered(area.top, area.height, midY, height)
	for (const placement of order) {
		const vertical = placement === 'top' || placement === 'bottom'
		const along = vertical ? midX - x : midY - y
		const span = vertical ? width : height
		const arrowCenter = arrow && along >= arrowInset && along <= span - arrowInset ? along : null
		const tip = arrowCenter == null ? 0 : TOOLTIP_ARROW_HEIGHT
		const depth = (vertical ? height : width) + tip
		if (room[placement] < depth + gap) continue

		const left = vertical ? x : placement === 'left' ? anchor.left - gap - depth : endX + gap
		const top = vertical ? (placement === 'top' ? anchor.top - gap - depth : endY + gap) : y
		const rect = { left, top, width: vertical ? width : depth, height: vertical ? depth : height }
		const body = {
			left: placement === 'right' ? left + tip : left,
			top: placement === 'bottom' ? top + tip : top,
			width, height
		}
		return { placement, rect, body, arrowCenter }
	}
	// 低矮容器中先保留正文和指定间距，四向都无法放置箭头时去掉箭头重试。
	return arrow ? placeTooltip(area, anchor, size, preferred, gap, false, previous, customSurface) : null
}
