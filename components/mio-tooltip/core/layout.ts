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
	/** 缩放原点相对外壳中心的偏移，单位 px。 */
	pivotX: number
	pivotY: number
}

// 字形方框与 .mio-tooltip-tip 的行盒同大，其余尺寸按 assets/arrow.ttf 的轮廓标定。
export const TOOLTIP_ARROW_BOX = 16
const TOOLTIP_ARROW_HEIGHT = 6
export const TOOLTIP_FLAT_HALF_WIDTH = 6
const curvedHalfWidth = 7.25
const arrowDepth = 3

// 滚回首选侧时多留一点空间，避免在刚好放得下的位置来回翻面。
const RETURN_MARGIN = 6

type PlacementOptions = {
	previous?: TooltipPlacement
	moving?: boolean
	customSurface?: boolean
}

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

/** 负余量立即避让。拖动保留可用方向，普通滚动留足余量才回切。 */
function chooseSide(space: Record<TooltipPlacement, number>, preferred: TooltipPlacement, options: PlacementOptions): TooltipPlacement | null {
	const other = opposite[preferred]
	const last = options.previous
	if (last != null && space[last] >= 0) {
		if (options.moving || last === preferred) return last
		if (space[preferred] >= RETURN_MARGIN) return preferred
		if (space[other] >= RETURN_MARGIN) return other
		return last
	}
	if (space[preferred] >= 0) return preferred
	if (space[other] >= 0) return other
	const cross = preferred === 'top' || preferred === 'bottom'
		? (space.left > space.right ? 'left' : 'right')
		: (space.top > space.bottom ? 'top' : 'bottom')
	return space[cross] >= 0 ? cross : null
}

/** 气泡沿锚点中心连续移动，只在碰到区域边缘时限制偏移。 */
function centered(start: number, length: number, center: number, size: number) {
	return Math.max(start, Math.min(center - size / 2, start + length - size))
}

/** 在已扣除安全边距的区域内放置气泡，跟随时优先保留仍能完整显示的方向。 */
export function placeTooltip(area: ElementBox, anchor: ElementBox, size: { width: number, height: number },
	preferred: TooltipPlacement, offset: number, arrow: boolean, options: PlacementOptions = {}): TooltipLayout | null {
	const { width, height } = size
	if (!validBox(area) || !validBox(anchor) || !(width > 0 && width <= area.width && height > 0 && height <= area.height)) return null
	const right = area.left + area.width
	const bottom = area.top + area.height
	const endX = anchor.left + anchor.width
	const endY = anchor.top + anchor.height
	if (anchor.left >= right || anchor.top >= bottom || endX <= area.left || endY <= area.top) return null

	const gap = Number.isFinite(offset) ? Math.max(0, offset) : MIO_GAP_SM
	// 能画箭头的边始终留出尖端高度。贴近圆角时只隐藏字形，外壳和可用方向都不变。
	const inset = arrow ? arrowMargin(width, height, options.customSurface ?? false) : Infinity
	const gapY = gap + (width >= 2 * inset ? TOOLTIP_ARROW_HEIGHT : 0)
	const gapX = gap + (height >= 2 * inset ? TOOLTIP_ARROW_HEIGHT : 0)
	const placement = chooseSide({
		top: anchor.top - area.top - height - gapY, bottom: bottom - endY - height - gapY,
		left: anchor.left - area.left - width - gapX, right: right - endX - width - gapX
	}, preferred, options)
	// 四向都放不下时让出箭头空间，保留正文和调用方指定的间距。
	if (!placement) return arrow ? placeTooltip(area, anchor, size, preferred, gap, false, options) : null

	const vertical = placement === 'top' || placement === 'bottom'
	const midX = anchor.left + anchor.width / 2
	const midY = anchor.top + anchor.height / 2
	const left = vertical ? centered(area.left, area.width, midX, width)
		: placement === 'left' ? anchor.left - gapX - width : endX + gapX
	const top = vertical ? (placement === 'top' ? anchor.top - gapY - height : endY + gapY)
		: centered(area.top, area.height, midY, height)
	const body = { left, top, width, height }
	const along = vertical ? midX - left : midY - top
	const span = vertical ? width : height
	const arrowCenter = along >= inset && along <= span - inset ? along : null
	// 对外只报告可见范围，预留的空白不参与重叠检测和缩放。
	const tip = arrowCenter == null ? 0 : TOOLTIP_ARROW_HEIGHT
	const rect = {
		left: placement === 'right' ? left - tip : left,
		top: placement === 'bottom' ? top - tip : top,
		width: vertical ? width : width + tip,
		height: vertical ? height + tip : height
	}
	const across = Math.max(0, Math.min(span, along)) - span / 2
	const pivotX = vertical ? across : (placement === 'left' ? 1 : -1) * (width / 2 + tip)
	const pivotY = vertical ? (placement === 'top' ? 1 : -1) * (height / 2 + tip) : across
	return { placement, rect, body, arrowCenter, pivotX, pivotY }
}
