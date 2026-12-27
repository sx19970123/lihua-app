import { usableBox } from './popover-layout'
import type { Box } from './popover-layout'

/** Android Vapor 偶尔只算出了固定层的尺寸，节点仍在屏幕原点。重新挂接后需要再量一次。 */
export function reattachDetachedLayer(node: UniElement, layer: Box, page: UniPage | null): boolean {
	// #ifdef APP-ANDROID
	if (layer.left !== 0 || layer.top >= 0) return false
	// 量测使用页面坐标。只有偏移恰好抵消页面顶部时才重挂，保留其他合法偏移。
	const origin = page?.pageBody?.top ?? 0
	if (origin > 0 && Math.abs(layer.top + origin) < 0.5) {
		node.style.setProperty('position', 'absolute')
		node.style.setProperty('position', 'fixed')
		return true
	}
	// #endif
	return false
}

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
