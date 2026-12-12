/** 仅在 iOS App 上判断系统主版本，具体门槛由各组件决定。 */
export function isIOSAtLeast(major: number): boolean {
	// #ifdef APP-IOS
	return parseInt(uni.getDeviceInfo().osVersion ?? '', 10) >= major
	// #endif
	// #ifndef APP-IOS
	return false
	// #endif
}
