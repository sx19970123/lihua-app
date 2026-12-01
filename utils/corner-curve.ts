import { STD_RADIUS } from '@/utils/tokens-std'
// #ifdef APP-ANDROID
import { readScreenRadius } from '@/uni_modules/lihua-corner'

let cachedScreenRadius = -1
// #endif

// 安卓贴底卡片内缩后与屏幕同心，其余平台用显式兜底或主圆角。
export const fitRadiusOf = (edgeGap : number, fallback : number = 0) : number => {
	// #ifdef APP-ANDROID
	if (cachedScreenRadius < 0) {
		try {
			cachedScreenRadius = readScreenRadius()
		} catch (e) {
			cachedScreenRadius = 0
		}
	}
	const radius = cachedScreenRadius - edgeGap
	if (radius > 0) {
		return Math.round(radius * 100) / 100
	}
	// #endif
	return fallback > 0 ? fallback : STD_RADIUS
}
