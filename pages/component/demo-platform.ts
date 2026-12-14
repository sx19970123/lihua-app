// 微信没有元素尺寸监听，嵌套过渡需要显式同步每一帧。
export function needsNestedFrameSync(): boolean {
	// #ifdef MP-WEIXIN
	return true
	// #endif
	// #ifndef MP-WEIXIN
	return false
	// #endif
}

// 遮罩自检显示页面底部避让和系统安全区，差值即 tabBar 占用的空间。
export function readDemoInsets(page?: UniPage | null): string {
	// #ifdef APP || WEB
	return `${page?.safeAreaInsets.bottom ?? 0} / ${uni.getWindowInfo().safeAreaInsets.bottom}`
	// #endif
	// #ifndef APP || WEB
	return ''
	// #endif
}

// Web 鼠标拖出预览区后继续跟踪，交给页面在松手、失焦或离开时解除监听。
export function trackDemoMouse(move: (event: MouseEvent) => void, end: (event: MouseEvent) => void, cancel: () => void) {
	// #ifdef WEB
	window.addEventListener('mousemove', move)
	window.addEventListener('mouseup', end)
	window.addEventListener('blur', cancel)
	return () => {
		window.removeEventListener('mousemove', move)
		window.removeEventListener('mouseup', end)
		window.removeEventListener('blur', cancel)
	}
	// #endif
	// #ifndef WEB
	return null
	// #endif
}
