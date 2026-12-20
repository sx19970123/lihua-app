import type { AvatarPresetSize, AvatarShape, AvatarSize } from './avatar-context'

/** 默认头像尺寸（px）。 */
export const AVATAR_DEFAULT_SIZE = 64

/** 同一外轮廓用于头像本体和头像组置顶按钮的投影。 */
export function resolveAvatarRadius(size: number, shape: AvatarShape, customRadius?: number): number {
	const half = size / 2
	if (customRadius != null && Number.isFinite(customRadius) && customRadius >= 0) {
		return Math.min(customRadius, half)
	}
	if (shape === 'square') return 0
	if (shape === 'rounded') return Math.min(Math.round(size * .28), half)
	return half
}

/** 预设尺寸档位与像素映射。 */
export const AVATAR_SIZE_MAP: Record<AvatarPresetSize, number> = {
	small: 48,
	default: AVATAR_DEFAULT_SIZE,
	large: 80,
	xl: 96
}

/** 将预设档位或数值解析为有限正像素尺寸。 */
export function resolveAvatarSize(raw?: AvatarSize): number {
	if (typeof raw === 'string' && Object.prototype.hasOwnProperty.call(AVATAR_SIZE_MAP, raw)) {
		return AVATAR_SIZE_MAP[raw as AvatarPresetSize]
	}
	if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
		return raw
	}
	return AVATAR_DEFAULT_SIZE
}
