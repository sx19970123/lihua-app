/** 全屏内容取页面正文尺寸。App 初次读取的窗口高度有时还包括原生导航栏或底栏。 */
export function readPageViewport(page: UniPage | null | undefined) {
	const win = uni.getWindowInfo()
	const width = win.windowWidth || win.screenWidth || 0
	let height = win.windowHeight
	let safe = win.safeAreaInsets?.bottom ?? 0
	// #ifdef APP
	const body = page?.pageBody
	if (body && body.height > 0) {
		height = body.height as number
		const reserved = Math.max(0, win.screenHeight - body.top - height)
		safe = Math.max(0, safe - reserved)
	}
	// #endif
	return { width, height, safe }
}
