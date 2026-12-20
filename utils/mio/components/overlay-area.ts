import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { ElementBox } from './measure'

/** 将页面已经让出的导航栏和底栏从安全边距中扣除。 */
export function readOverlayArea(page: UniPage | null): ElementBox {
	const win = uni.getWindowInfo()
	const safe = win.safeAreaInsets
	const left = (safe?.left ?? 0) + MIO_GAP_SM
	let height = win.windowHeight
	let top = 0
	let bottom = safe?.bottom ?? 0
	// #ifdef APP
	const origin = page?.pageBody?.top ?? win.windowTop ?? 0
	top = Math.max(0, (safe?.top ?? 0) - origin)
	bottom = Math.max(0, (page?.safeAreaInsets?.bottom ?? bottom) - Math.max(0, win.screenHeight - origin - win.windowHeight))
	// #endif
	// #ifdef WEB
	// Web 的 windowHeight 已扣除上下栏，锚点坐标却以浏览器视口为原点。
	height += (win.windowTop ?? 0) + (win.windowBottom ?? 0)
	top = Math.max(win.windowTop ?? 0, safe?.top ?? 0)
	bottom = Math.max(win.windowBottom ?? 0, bottom)
	// #endif
	return { left, top: top + MIO_GAP_SM,
		width: win.windowWidth - left - (safe?.right ?? 0) - MIO_GAP_SM,
		height: height - top - bottom - 2 * MIO_GAP_SM }
}
