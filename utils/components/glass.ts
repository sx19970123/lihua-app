// 平台条件同时用于模板；非 iOS 产物中不会出现原生玻璃标签。
export function supportsGlass(): boolean {
	// #ifdef APP-IOS
	return parseInt(uni.getDeviceInfo().osVersion ?? '', 10) >= 26
	// #endif
	// #ifndef APP-IOS
	return false
	// #endif
}

export interface GlassOptions {
	enabled?: boolean
	interactive?: boolean
	/** 原生玻璃着色，接受单个颜色值。 */
	tintColor?: string
}

export function resolveGlassOptions(options?: GlassOptions) {
	const enabled = options?.enabled === true && supportsGlass()
	return {
		enabled,
		interactive: enabled && options?.interactive === true,
		tintColor: options?.tintColor
	}
}
