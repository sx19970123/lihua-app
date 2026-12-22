import { splitGraphemes } from '@/utils/mio/components/graphemes'
import type { AvatarContentKind } from '../types'
export { AVATAR_DEFAULT_SIZE, AVATAR_SIZE_MAP, resolveAvatarRadius, resolveAvatarSize } from '@/shared/mio/avatar-size'

/** 默认头像图标名，来自内置 mio-icon 字体。 */
export const AVATAR_DEFAULT_ICON = 'person'

/** 默认最大文本字符数。 */
export const AVATAR_DEFAULT_MAX_LENGTH = 2

/** 图标字号占内容区直径比例（补偿字体图标内置留白）。 */
const ICON_RATIO = 0.72
/** 文本最大高度字号占内容区直径比例。 */
const TEXT_HEIGHT_RATIO = 0.48
/** 文本左右留白占内容区直径比例。 */
const TEXT_PAD_RATIO = 0.1
/** 文本行高相对字号的倍率。 */
const TEXT_LINE_HEIGHT_RATIO = 1.2

/** 将描边宽度钳制到合理区间，描边计入头像总尺寸。 */
export function resolveAvatarBorderWidth(raw: number | undefined, size: number): number {
	if (raw == null || !Number.isFinite(raw) || raw <= 0) return 0
	return Math.min(raw, size / 2)
}

/** 计算同心内裁切层圆角半径。 */
export function resolveAvatarInnerRadius(outerRadius: number, borderWidth: number): number {
	return Math.max(0, outerRadius - borderWidth)
}

/** 按内容区直径计算默认图标尺寸。 */
export function resolveAvatarIconSize(innerSize: number): number {
	if (innerSize <= 0) return 0
	return Math.max(1, Math.min(innerSize, Math.round(innerSize * ICON_RATIO)))
}

/** 估算文本的视觉宽度（以全角字符为 1 单位）。 */
export function estimateAvatarTextUnits(text: string): number {
	let units = 0
	for (const ch of splitGraphemes(text)) {
		const code = ch.codePointAt(0) ?? 0
		if (ch.includes('\u20e3')) {
			units += 1
		} else if (code >= 65 && code <= 90) {
			units += 0.72
		} else if (code < 128) {
			units += 0.58
		} else {
			units += 1
		}
	}
	return units
}

/** 按 maxLength 裁剪显示文本（按完整字素计数）。 */
export function formatAvatarText(raw: string | undefined, maxLength?: number): string {
	const trimmed = raw?.trim() ?? ''
	if (trimmed === '') return ''
	const limit = maxLength != null && Number.isFinite(maxLength) && maxLength >= 1
		? Math.floor(maxLength)
		: AVATAR_DEFAULT_MAX_LENGTH
	return trimmed.length <= limit ? trimmed : splitGraphemes(trimmed, limit).join('')
}

/** 按内容区空间与文本视觉宽度连续计算成对字号、行高与水平内距。 */
export function resolveAvatarTextMetrics(
	innerSize: number,
	text: string
): { fontSize: number, lineHeight: number, padX: number } {
	if (innerSize <= 0) return { fontSize: 0, lineHeight: 0, padX: 0 }
	const padX = Math.max(2, Math.round(innerSize * TEXT_PAD_RATIO))
	const available = Math.max(1, innerSize - padX * 2)
	const units = estimateAvatarTextUnits(text)
	const maxByHeight = innerSize * TEXT_HEIGHT_RATIO
	const maxByWidth = units > 0 ? available / units : maxByHeight
	const fontSize = Math.max(1, Math.floor(Math.min(maxByHeight, maxByWidth)))
	const lineHeight = Math.max(fontSize, Math.round(fontSize * TEXT_LINE_HEIGHT_RATIO))
	return { fontSize, lineHeight, padX }
}

/** 按优先级解析当前展示的内容类型。 */
export function resolveAvatarContentKind(
	hasDefaultSlot: boolean,
	imageLoaded: boolean,
	trimmedText: string
): AvatarContentKind {
	if (hasDefaultSlot) return 'slot'
	if (imageLoaded) return 'image'
	if (trimmedText !== '') return 'text'
	return 'icon'
}
