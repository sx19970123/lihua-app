import { splitGraphemes } from '@/utils/mio/components/graphemes'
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

/** 字号按同类字符的平均宽度计算，绘制时另计接近全角的字母和符号。 */
function estimateAvatarTextUnits(text: string) {
	let units = 0
	let glyphUnits = 0
	for (const ch of splitGraphemes(text)) {
		const code = ch.codePointAt(0) ?? 0
		let unit = 1
		if (code < 128 && !ch.includes('\u20e3')) unit = code >= 65 && code <= 90 ? 0.72 : 0.58
		units += unit
		// 组合音标与字母属于同一字素，按基字符判断宽度。
		glyphUnits += 'MWmw@%'.includes(ch.charAt(0)) ? 1 : unit
	}
	return { units, glyphUnits }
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

/** 按内容区空间计算成对字号、行高与绘制宽度。 */
export function resolveAvatarTextMetrics(innerSize: number, text: string) {
	if (innerSize <= 0) return { fontSize: 0, lineHeight: 0, padX: 0, width: 0, scaleX: 1 }
	const padX = Math.max(2, Math.round(innerSize * TEXT_PAD_RATIO))
	const available = Math.max(1, innerSize - padX * 2)
	const { units, glyphUnits } = estimateAvatarTextUnits(text)
	const maxByHeight = innerSize * TEXT_HEIGHT_RATIO
	const maxByWidth = units > 0 ? available / units : maxByHeight
	const fontSize = Math.max(1, Math.floor(Math.min(maxByHeight, maxByWidth)))
	const lineHeight = Math.max(fontSize, Math.round(fontSize * TEXT_LINE_HEIGHT_RATIO))
	// 留白已参与字号估算，绘制可用整个内容区。仅超出内径时横向收窄。
	const width = Math.max(innerSize, Math.ceil(fontSize * glyphUnits))
	const scaleX = width > innerSize ? innerSize * (1 - TEXT_PAD_RATIO) / width : 1
	return { fontSize, lineHeight, padX, width, scaleX }
}
