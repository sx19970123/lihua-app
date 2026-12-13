import { MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import { validBox } from '@/utils/mio/components/measure'
import { alignPopoverLeft, clamp, GAP } from './popover-layout'
import type { Box, Placement } from './popover-layout'

export type PreviewPlacement = Placement & { preview: Box }

/** 保留原卡片中心，按比例放大或缩小，只有超出安全区时才平移。 */
function fitPreview(area: Box, anchor: Box, scale: number): Box {
	const width = anchor.width * scale
	const height = anchor.height * scale
	return {
		left: clamp(anchor.left + (anchor.width - width) / 2, area.left, area.left + area.width - width),
		top: clamp(anchor.top + (anchor.height - height) / 2, area.top, area.top + area.height - height),
		width, height
	}
}

/** 在固定层局部坐标中排布预览和菜单，保持原卡片可辨认，溢出的选项由菜单滚动。 */
export function placePreview(area: Box, anchor: Box, content: Box, reserveSubmenu = false, previewScale = 1.03): PreviewPlacement | null {
	if (!validBox(area) || !validBox(anchor) || !validBox(content)) return null
	const right = area.left + area.width
	const bottom = area.top + area.height
	if (anchor.left >= right || anchor.left + anchor.width <= area.left
		|| anchor.top >= bottom || anchor.top + anchor.height <= area.top) return null

	// 有分支时预留返回行和三行操作。小窗中至少留一半给预览的缩放空间。
	const gap = Math.min(GAP, area.height / 3)
	const available = area.height - gap
	const desired = reserveSubmenu ? MIO_ROW_HEIGHT * 4 : Math.min(content.height, MIO_ROW_HEIGHT * 3)
	const reserve = Math.min(desired, available / 2)
	const scale = Math.min(previewScale, area.width / anchor.width, (available - reserve) / anchor.height)
	const preview = fitPreview(area, anchor, scale)
	const width = Math.min(content.width, area.width)
	const left = alignPopoverLeft(area, preview.left, preview.left + preview.width, width)

	// 能完整展示时只上移缺少的距离。长菜单保留操作区后，最多再争取一行，避免把预览推到屏顶。
	const capacity = available - preview.height
	const room = bottom - preview.top - preview.height - gap
	const minimum = reserveSubmenu ? Math.min(desired, capacity) : reserve
	const height = content.height <= capacity + 0.5
		? Math.min(content.height, capacity)
		: Math.min(capacity, Math.max(minimum, room + MIO_ROW_HEIGHT))
	// 仅在首次排布时给子菜单让位，短菜单的可见高度仍由自身内容决定。
	const required = reserveSubmenu ? Math.max(height, minimum) : height
	preview.top -= Math.max(0, required - room)
	return {
		preview, left, top: preview.top + preview.height + gap, width, height,
		originX: clamp(preview.left + preview.width / 2 - left, 0, width),
		originY: 0, scrollable: content.height - height > 0.5
	}
}
