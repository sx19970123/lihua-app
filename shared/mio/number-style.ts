import type { StyleValue } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { MIO_LEADING_BASE, MIO_TEXT_BASE } from '@/utils/mio/tokens'

type Style = Record<string, string | number>

/** 静态数字、滚动数位和带单位的数值布局共用列宽，以字号为单位。 */
export const MIO_DIGIT_WIDTH_EM = 0.64
export const MIO_SIGN_WIDTH_EM = 0.45
export const MIO_POINT_WIDTH_EM = 0.32

/** 仅用于单独渲染的符号和单位，避免把量宽字符写入数值、事件和无障碍文本。 */
export function naturalWidthText(text: string) {
	// #ifdef APP-IOS
	// Vapor 对单字符的量宽会撑开小数点、裁切 %。零宽空格让它按字符串自然排版。
	if (text.length === 1 && !/\d/.test(text)) return text + '\u200b'
	// #endif
	return text
}

// 脚本布局和文本样式统一使用正的像素值。
function pixels(value: string | number, fallback: number) {
	const px = typeof value === 'string' ? Number(value.trim().replace(/px$/, '')) : value
	return Number.isFinite(px) && px > 0 ? px : fallback
}

/** 每个数字占一格，字号变化时同步调整格宽。 */
export function tabularDigitStyle(text: Style) {
	return { ...text, width: pixels(text.fontSize, MIO_TEXT_BASE) * MIO_DIGIT_WIDTH_EM + 'px' }
}

/** App 的 text 不继承 view 字体，裁切窗口和数字共用同一份字号、行高。 */
export function numberStyle(style: StyleValue) {
	const root: Style = {}
	const text: Style = {}
	for (const [key, value] of Object.entries(normalizeStyleObject(style))) {
		const prop = key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
		if (['color', 'fontSize', 'lineHeight', 'fontWeight', 'fontFamily', 'fontStyle'].includes(prop)) {
			text[prop] = value
		} else {
			root[key] = value
		}
	}
	const size = pixels(text.fontSize, MIO_TEXT_BASE)
	const height = pixels(text.lineHeight, Math.ceil(size * MIO_LEADING_BASE / MIO_TEXT_BASE))
	text.fontSize = size + 'px'
	text.lineHeight = height + 'px'
	return { root, text, size, height }
}
