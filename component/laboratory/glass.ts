// 平台条件同时用于模板；非 iOS 产物中不会出现原生玻璃标签。
export function supportsGlass(): boolean {
	// #ifdef APP-IOS
	return parseInt(uni.getDeviceInfo().osVersion ?? '', 10) >= 26
	// #endif
	// #ifndef APP-IOS
	return false
	// #endif
}
