import type { StyleValue } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import type { IconProps } from '../types'

type Style = Record<string, string | number>
type Shift = { x: number, y: number }

/** 按样式数组的顺序合并，避免 fontSize 和 font-size 同时存在时显示字号与计算字号不一致。 */
function applyRootStyle(style: Style, root: StyleValue) {
	if (!root) return
	if (Array.isArray(root)) {
		for (const part of root) applyRootStyle(style, part)
		return
	}
	const values = normalizeStyleObject(root)
	for (const key in values) {
		const value = values[key]
		if (key === 'fontSize' || key === 'font-size') {
			// Web 会忽略无单位的非零字号，导致渲染沿用旧值。
			if (typeof value !== 'number') style['font-size'] = value
			else if (Number.isFinite(value) && value > 0) style['font-size'] = value + 'px'
		} else style[key] = value
	}
}

/** 字典以 em 为单位，无法得知实际字号时按字形节点的宽高折算。 */
function opticalTranslation(shift: Shift, font: string | number | undefined) {
	const px = typeof font === 'number' ? font
		: typeof font === 'string' && font.endsWith('px') ? Number(font.slice(0, -2)) : 0
	const sized = Number.isFinite(px) && px > 0
	const scale = sized ? px : 100
	const unit = sized ? 'px' : '%'
	const x = Math.round(shift.x * scale * 100000) / 100000
	const y = Math.round(shift.y * scale * 100000) / 100000
	return 'translate(' + x + unit + ', ' + y + unit + ')'
}

/** 从右往左执行光学平移、镜像、静态旋转和调用方变换。保留字体默认行高。 */
export function iconStyle(props: IconProps, fontFamily: string, shift?: Shift): Style {
	const style: Style = { 'font-family': fontFamily }
	const { size, color, rootStyle, rotate, flip } = props
	const sized = size != null && Number.isFinite(size) && size > 0
	if (sized) style['font-size'] = size + 'px'
	if (color != null) style.color = color
	if (rootStyle) applyRootStyle(style, rootStyle)

	let transform = typeof style.transform === 'string' ? style.transform.trim() : ''
	if (transform === 'none') transform = ''
	if (rotate != null && Number.isFinite(rotate) && rotate !== 0) transform += ' rotate(' + rotate + 'deg)'
	if (flip === 'horizontal') transform += ' scale(-1, 1)'
	else if (flip === 'vertical') transform += ' scale(1, -1)'
	else if (flip === 'both') transform += ' scale(-1, -1)'
	if (shift) transform += ' ' + opticalTranslation(shift, !rootStyle && sized ? size : style['font-size'])
	if (transform) style.transform = transform.trim()
	return style
}
