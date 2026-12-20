import type { MioPlatform } from './types/platform'

export type MioPlatformKey = keyof MioPlatform<unknown>

/** 只根据编译目标识别平台，手机浏览器和微信小程序不走 App 分支。 */
export function getMioConfigPlatform(): MioPlatformKey | undefined {
	// #ifdef APP-IOS
	return 'app-ios'
	// #endif
	// #ifdef APP-ANDROID
	return 'app-android'
	// #endif
	// #ifdef APP-HARMONY
	return 'app-harmony'
	// #endif
	// #ifdef MP-WEIXIN
	return 'mp-weixin'
	// #endif
	// #ifdef WEB
	return 'web'
	// #endif
	return undefined
}

// 具体平台优先，末尾的 undefined 表示对象自身的通用值。
const fallback = [undefined]
const paths: Record<MioPlatformKey, readonly (MioPlatformKey | undefined)[]> = {
	'app-ios': ['app-ios', 'app', undefined],
	'app-android': ['app-android', 'app', undefined],
	'app-harmony': ['app-harmony', 'app', undefined],
	'mp-weixin': ['mp-weixin', 'mp', undefined],
	web: ['web', undefined],
	app: ['app', undefined],
	mp: ['mp', undefined]
}

/** 未识别的目标只使用通用值。 */
export function getMioConfigPath(platform = getMioConfigPlatform()): readonly (MioPlatformKey | undefined)[] {
	return platform === undefined ? fallback : paths[platform]
}
