import { usableBox } from './popover-layout'
import type { Box } from './popover-layout'

/** 量测固定层的实际边界，只扣除仍覆盖在其上的安全区和栏位。 */
export function readPopoverArea(layer: Box, page: UniPage | null): Box {
	const win = uni.getWindowInfo()
	const safe = win.safeAreaInsets
	let top = 0
	let bottom = safe?.bottom ?? 0
	// #ifdef APP
	const origin = page?.pageBody?.top ?? win.windowTop ?? 0
	top = Math.max(0, (safe?.top ?? 0) - origin)
	const outsideBottom = Math.max(0, win.screenHeight - origin - layer.height)
	bottom = Math.max(0, (page?.safeAreaInsets?.bottom ?? bottom) - outsideBottom)
	// #endif
	// #ifdef WEB
	top = Math.max(win.windowTop ?? 0, safe?.top ?? 0)
	bottom = Math.max(win.windowBottom ?? 0, bottom)
	// #endif
	return usableBox(layer, { left: safe?.left ?? 0, right: safe?.right ?? 0, top, bottom })
}
