import { pickTextOnTint } from './color'
import { STD_EMPHASIS, STD_EMPHASIS_BG, STD_EMPHASIS_BG_DARK, STD_EMPHASIS_DARK } from '../tokens-std'

const TINTED_BLACK_TEXT_MIN_LUMINANCE = 0.70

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
	/** 已知的实际不透明底色（#RGB / #RRGGBB），用于支持自动前景色的组件。 */
	backgroundColor?: string
}

export function resolveGlassForeground(tint : string, isDark : boolean, backgroundColor ?: string) : string {
	const backdrop = isDark ? STD_EMPHASIS_BG_DARK : STD_EMPHASIS_BG
	return pickTextOnTint(tint, backdrop, backgroundColor, TINTED_BLACK_TEXT_MIN_LUMINANCE)
		?? (isDark ? STD_EMPHASIS_DARK : STD_EMPHASIS)
}

export function resolveGlassOptions(options?: GlassOptions) {
	const enabled = options?.enabled === true && supportsGlass()
	return {
		enabled,
		interactive: enabled && options?.interactive === true,
		tintColor: options?.tintColor
	}
}
