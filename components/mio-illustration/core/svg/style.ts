import { parseTint } from '@/utils/mio/components/color'
import { length, numbers, type Attributes } from './model'

const named: Record<string, string> = {
	black: '#000', white: '#fff', silver: '#c0c0c0', gray: '#808080', grey: '#808080',
	red: '#f00', maroon: '#800000', green: '#008000', lime: '#0f0', olive: '#808000',
	blue: '#00f', navy: '#000080', yellow: '#ff0', orange: '#ffa500', purple: '#800080',
	teal: '#008080', aqua: '#0ff', cyan: '#0ff', fuchsia: '#f0f', magenta: '#f0f'
}

/** 只传数值色道给绘制端，不把 SVG 的 url() 或脚本交给宿主解析。 */
function color(input: string): number[] {
	const value = input.trim().toLowerCase()
	if (value === 'none' || value === 'transparent') return [0, 0, 0, 0]
	const tint = parseTint(Object.prototype.hasOwnProperty.call(named, value) ? named[value] : value)
	if (!tint) throw new Error('不支持的 SVG 颜色 ' + value.slice(0, 48))
	const hex = tint.color.slice(1)
	const rgb = parseInt(hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex, 16)
	return [rgb >> 16, (rgb >> 8) & 255, rgb & 255, tint.alpha]
}

/** 先应用展示属性，再覆盖内联 style。 */
export function presentation(attrs: Attributes) {
	if (attrs.style) {
		for (const declaration of attrs.style.split(';')) {
			const at = declaration.indexOf(':')
			if (at < 0) continue
			const name = declaration.slice(0, at).trim()
			if (/^[a-z-]+$/.test(name)) attrs[name] = declaration.slice(at + 1).trim()
		}
	}
	for (const key of ['clip-path', 'mask', 'filter', 'vector-effect', 'marker-start', 'marker-mid', 'marker-end']) {
		if (attrs[key] && attrs[key] !== 'none') throw new Error('动态 SVG 不支持 ' + key)
	}
	return attrs
}

export const identity = [1, 0, 0, 1, 0, 0]

/** SVG 按父坐标系在左、子变换在右的顺序合成仿射矩阵。 */
export function multiply([a, b, c, d, e, f]: number[], [x, y, z, w, u, v]: number[]) {
	return [a*x + c*y, b*x + d*y, a*z + c*w, b*z + d*w, a*u + c*v + e, b*u + d*v + f]
}

/** 归一化省略的中心、缩放或平移参数，在角度插值后才转成矩阵。 */
export function transformArgs(type: string, args: number[]) {
	const [x, y, z] = args
	if (type === 'translate' && (args.length === 1 || args.length === 2)) return [x, y ?? 0]
	if (type === 'scale' && (args.length === 1 || args.length === 2)) return [x, y ?? x]
	if (type === 'rotate' && (args.length === 1 || args.length === 3)) return [x, y ?? 0, z ?? 0]
	if ((type === 'skewX' || type === 'skewY') && args.length === 1) return args
	if (type === 'matrix' && args.length === 6) return args
	throw new Error('无效的 SVG 变换 ' + type)
}

/** 绘制端共享 [a,b,c,d,e,f] 顺序。 */
export function matrix(type: string, args: number[]) {
	const [x, y, z] = args
	if (type === 'matrix') return args
	if (type === 'translate') return [1, 0, 0, 1, x, y]
	if (type === 'scale') return [x, 0, 0, y, 0, 0]
	const angle = x * Math.PI / 180
	if (type === 'skewX') return [1, 0, Math.tan(angle), 1, 0, 0]
	if (type === 'skewY') return [1, Math.tan(angle), 0, 1, 0, 0]
	const c = Math.cos(angle), s = Math.sin(angle)
	return [c, s, -s, c, y - c*y + s*z, z - s*y - c*z]
}

/** 一个 transform 属性可以按顺序声明多次变换。 */
function transform(input: string) {
	const pattern = /[\s,]*([a-zA-Z]+)\s*\(([^()]*)\)/y
	let result = identity
	input = input.trim()
	while (pattern.lastIndex < input.length) {
		const part = pattern.exec(input)
		if (!part) throw new Error('SVG 变换格式错误')
		result = multiply(result, matrix(part[1], transformArgs(part[1], numbers(part[2]))))
	}
	return result
}

export const defaults: Record<string, number[]> = {
	opacity: [1], transform: identity, fill: [0, 0, 0, 1], stroke: [0, 0, 0, 0],
	'fill-opacity': [1], 'stroke-opacity': [1], 'stroke-width': [1], 'stroke-dashoffset': [0]
}

/** 展示属性与关键帧共用单位、颜色、透明度解析。 */
export function property(name: string, input: string) {
	if (name === 'transform') return transform(input)
	if (name === 'fill' || name === 'stroke') return color(input)
	if (name.endsWith('opacity')) {
		const alpha = input.endsWith('%') ? length(input.slice(0, -1)) / 100 : length(input)
		return [Math.max(0, Math.min(alpha, 1))]
	}
	return [length(input)]
}
