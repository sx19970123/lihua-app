import type { StyleValue } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { MIO_LEADING_BASE, MIO_TEXT_BASE } from '@/utils/mio/tokens'
import type { Column } from './roll'

type Style = Record<string, string | number>

// 脚本布局和文本样式统一使用正的像素值。
function pixels(value: string | number, fallback: number) {
	const px = typeof value === 'string' ? Number(value.trim().replace(/px$/, '')) : value
	return Number.isFinite(px) && px > 0 ? px : fallback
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

/** 数字等宽，分隔符按字符估算占位，单位为字号。 */
function columnWidth(key: string, char: string) {
	if (key === 'sign') return 0.45
	if (key === 'point') return 0.32
	if (!key.startsWith('s')) return 0.64
	let em = 0
	for (const c of char) em += /[.,'\s]/.test(c) ? 0.32 : c.charCodeAt(0) < 128 ? 0.65 : 1
	return em
}

/** 字符绘制框始终保持单行，增减位数时字形随占位同宽收放。 */
export function layoutColumns(columns: Column[], style: ReturnType<typeof numberStyle>) {
	const { text, size, height } = style
	const glyphs: { id: string, char: string, style: Style }[] = []
	let x = 0
	for (const { key, width, layers } of columns) {
		const char = layers[0]?.char ?? ''
		const advance = columnWidth(key, char) * size * width
		const box = size * Math.max(1, char.length)
		const scale = width === 1 ? '' : ' scaleX(' + width + ')'
		for (const layer of layers) {
			glyphs.push({
				id: key + '-' + layer.char, char: layer.char,
				style: {
					...text, width: box + 'px', left: x + (advance - box) / 2 + 'px',
					transform: 'translateY(' + layer.y * height + 'px)' + scale, opacity: width
				}
			})
		}
		x += advance
	}
	return { glyphs, window: { width: Math.ceil(x) + 'px', height: height + 'px' } }
}
