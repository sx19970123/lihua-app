import { MIO_GAP_LG, MIO_GAP_SM, MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import { validBox } from '@/utils/mio/components/measure'
import type { ElementBox as Box } from '@/utils/mio/components/measure'

export type { Box }
export type Placement = Box & { originX: number, originY: number, scrollable: boolean, maxScale?: number }
type Side = 'bottom' | 'top' | 'left' | 'right'

// 浮层边距和触发元素间距分别控制，坐标单位均为页面逻辑 px。
const INSET = MIO_GAP_SM
export const GAP = MIO_GAP_SM

/** 把安全区与页面固定层求交，排除导航栏和底部栏已占用的空间。 */
export function usableBox(layer: Box, insets: { left: number, top: number, right: number, bottom: number }): Box {
	const left = INSET + insets.left
	const top = INSET + insets.top
	return { left, top, width: layer.width - left - INSET - insets.right, height: layer.height - top - INSET - insets.bottom }
}

/** 将坐标限制在指定区间。 */
export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

/** 上下排布时，按触发中心所在的三等分区域贴左、居中或贴右。 */
export function alignPopoverLeft(area: Box, startX: number, endX: number, width: number): number {
	const right = area.left + area.width
	const midX = (startX + endX) / 2
	const third = area.width / 3
	let left = midX - width / 2
	if (midX < area.left + third) left = startX
	else if (midX > right - third) left = endX - width
	return clamp(left, area.left, right - width)
}

/** 贴顶锚点的侧边面板也可能绕顶角缩放，先看面板与锚点的水平间隔。 */
export function openedSide(panel: Placement, anchor: Box): Side {
	if (panel.left >= anchor.left + anchor.width) return 'right'
	if (panel.left + panel.width <= anchor.left) return 'left'
	return panel.originY === 0 ? 'bottom' : 'top'
}

/** 首次优先完整放在下方或上方，再试侧边。仅内容变化时尽量留在原侧滚动。 */
export function placePopover(area: Box, anchor: Box, content: Box, reserveSubmenu = false, previous?: Placement | null): Placement | null {
	if (!validBox(area) || !validBox(anchor) || !validBox(content)) return null
	const right = area.left + area.width
	const bottom = area.top + area.height
	const startX = Math.max(area.left, anchor.left)
	const endX = Math.min(right, anchor.left + anchor.width)
	const startY = Math.max(area.top, anchor.top)
	const endY = Math.min(bottom, anchor.top + anchor.height)
	if (endX <= startX || endY <= startY) return null

	// 顶部在常规边距外给悬浮阴影再留 16px。仅收窄面板范围，贴顶按钮仍可触发。
	const topLimit = area.top + Math.min(MIO_GAP_LG, Math.max(0, area.height - MIO_ROW_HEIGHT))
	const width = Math.min(content.width, area.width)
	const below = bottom - Math.max(topLimit, endY + GAP)
	const above = startY - topLimit - GAP
	const before = startX - area.left - GAP
	const after = right - endX - GAP
	const midX = (startX + endX) / 2
	const midY = (startY + endY) / 2
	let side: Side = 'bottom'
	let height = Math.min(bottom - topLimit, content.height)
	// 只有一个入口时也要给下一级的返回行和首个选项留位置，不撑高当前面板。
	const required = reserveSubmenu ? Math.max(height, MIO_ROW_HEIGHT * 2) : height
	const current = previous == null ? null : openedSide(previous, anchor)
	// 过长的菜单至少露出两行，分支的返回行也要有位置。
	const minimum = Math.min(required, MIO_ROW_HEIGHT * 2)
	if (current === 'bottom' && below >= minimum) {
		height = Math.min(height, below)
	} else if (current === 'top' && above >= minimum) {
		side = 'top'
		height = Math.min(height, above)
	} else if ((current === 'left' && before >= width) || (current === 'right' && after >= width)) {
		side = current
	} else if (below < required) {
		if (above >= required) {
			side = 'top'
		} else if (Math.max(before, after) >= width) {
			side = after >= before ? 'right' : 'left'
		} else {
			side = below >= above ? 'bottom' : 'top'
			const room = Math.max(above, below)
			// 触发元素几乎占满窗口时允许遮挡，至少保证一行可以操作。
			height = Math.min(height, Math.max(MIO_ROW_HEIGHT, room))
		}
	}

	let left: number
	let top = midY - height / 2
	if (side === 'bottom' || side === 'top') {
		left = alignPopoverLeft(area, startX, endX, width)
		top = side === 'bottom' ? endY + GAP : startY - GAP - height
	} else {
		left = clamp(side === 'right' ? endX + GAP : startX - GAP - width, area.left, right - width)
	}
	top = clamp(top, topLimit, bottom - height)
	// 缩放原点取触发中心在面板近边的投影，紧贴边缘时也随按钮移动。
	return {
		left, top, width, height,
		// 两个高度都含面板内边距和描边，忽略半个逻辑像素以内的量测误差。
		scrollable: content.height - height > 0.5,
		originX: side === 'left' ? width : side === 'right' ? 0 : clamp(midX - left, 0, width),
		originY: side === 'top' ? height : side === 'bottom' ? 0 : clamp(midY - top, 0, height)
	}
}
