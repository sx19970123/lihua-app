import { MIO_DIGIT_WIDTH_EM, MIO_SIGN_WIDTH_EM, MIO_POINT_WIDTH_EM, type numberStyle } from '@/shared/mio/number-style'
import type { Column } from './roll'

type Style = Record<string, string | number>

/** 数字等宽，分隔符按字符估算占位，单位为字号。 */
function columnWidth(key: string, char: string) {
	if (key === 'sign') return MIO_SIGN_WIDTH_EM
	if (key === 'point') return MIO_POINT_WIDTH_EM
	if (!key.startsWith('s')) return MIO_DIGIT_WIDTH_EM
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
