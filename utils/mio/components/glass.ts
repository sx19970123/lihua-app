import { pickTextOnTint } from './color'
import { isIOSAtLeast } from './platform'
import { MIO_EMPHASIS, MIO_EMPHASIS_BG, MIO_EMPHASIS_BG_DARK, MIO_EMPHASIS_DARK } from '../tokens'

const TINTED_BLACK_TEXT_MIN_LUMINANCE = 0.70

// 平台条件同时用于模板；非 iOS 产物中不会出现原生玻璃标签。
export function supportsGlass(): boolean {
	return isIOSAtLeast(26)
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
	const backdrop = isDark ? MIO_EMPHASIS_BG_DARK : MIO_EMPHASIS_BG
	return pickTextOnTint(tint, backdrop, backgroundColor, TINTED_BLACK_TEXT_MIN_LUMINANCE)
		?? (isDark ? MIO_EMPHASIS_DARK : MIO_EMPHASIS)
}

export function resolveGlassOptions(options?: GlassOptions) {
	const enabled = options?.enabled === true && supportsGlass()
	// 原生 tint 只接受单色。空白或渐变交回组件选择默认着色。
	const tint = options?.tintColor?.trim()
	return {
		enabled,
		interactive: enabled && options?.interactive === true,
		tintColor: tint && !/gradient\s*\(/i.test(tint) ? tint : undefined
	}
}
