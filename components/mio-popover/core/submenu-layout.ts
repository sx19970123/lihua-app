import { MIO_GAP_LG, MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import { clamp } from './popover-layout'
import type { Box, Placement } from './popover-layout'
import type { PanelPlan } from './preview-presentation'

/** 普通面板的缩放原点标识靠近按钮的一边。预览模式始终从卡片下方开始。 */
export function submenuRange(area: Box, root: PanelPlan) {
	let bottom = area.top + area.height
	if ('preview' in root) return { top: root.top, bottom }
	// 小窗里优先保留返回行和一项操作，再为顶部阴影让位。
	const minimum = Math.min(area.height, MIO_ROW_HEIGHT * 2)
	let top = area.top + Math.min(MIO_GAP_LG, area.height - minimum)
	if (root.originY === 0) {
		top = clamp(root.top, top, bottom - minimum)
	} else if (root.originY === root.height) {
		bottom = Math.max(root.top + root.height, top + minimum)
	}
	return { top, bottom }
}

/** 各级沿用根菜单的左右边缘，纵向对齐父菜单滚动后的展开项。 */
export function placeSubmenu(area: Box, root: PanelPlan, rowTop: number, contentHeight: number): Placement {
	const range = submenuRange(area, root)
	const { left, width } = root
	const height = Math.min(contentHeight, range.bottom - range.top)
	// 优先对齐展开项，底部空间不足时向上覆盖父层，超长部分由当前层滚动。
	const top = clamp(rowTop, range.top, range.bottom - height)
	return {
		left, top, width, height, scrollable: contentHeight - height > 0.5,
		originX: width / 2,
		originY: clamp(rowTop + MIO_ROW_HEIGHT / 2 - top, 0, height)
	}
}
