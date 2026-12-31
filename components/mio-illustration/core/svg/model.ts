// 每一帧按同样的列顺序传给 Canvas、Swift、Kotlin 和 ArkTS。路径在整个播放期不变。
export interface Figure {
	// 绝对坐标指令。0 M(x,y)，1 L(x,y)，2 C(x1,y1,x2,y2,x,y)，3 Z。
	path: number[]
	dash: number[]
	// 第一段空隙能容纳整条路径，偏移恰好落在其起点时不绘制圆头。
	gapCovers: boolean
	cap: 'butt' | 'round' | 'square'
	join: 'miter' | 'round' | 'bevel'
	miter: number
	evenOdd: boolean
	// [秒, a,b,c,d,e,f, 填充 RGBA, 描边 RGBA, 线宽, 虚线偏移]。RGB 0..255，透明度 0..1。
	frames: number[][]
}

export interface Movie {
	box: number[]
	duration: number
	loop: boolean
	figures: Figure[]
}

export type Attributes = Record<string, string>

/** 元素只在解析期存活，文字和外部脚本不进入播放计划。 */
export interface SvgElement {
	tag: string
	attrs: Attributes
	children: SvgElement[]
}

export const MAX_SOURCE = 1024 * 1024

/** 有限坐标、缩放和时间是向原生传递数据的前提。 */
export function scalar(value: number) {
	if (!Number.isFinite(value) || Math.abs(value) > 1e7) throw new Error('SVG 数值超出范围')
	return value
}

/** 单位坐标使用 SVG 用户单位或 px。 */
export function length(value: string | undefined, fallback = 0) {
	if (value == null) return fallback
	if (!value.trim()) throw new Error('缺少 SVG 长度')
	return scalar(Number(value.trim().replace(/px$/, '')))
}

/** 检查数字之间的分隔符，支持科学计数、前导小数点与相邻负号。 */
export function numbers(value: string): number[] {
	const pattern = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g
	const data: number[] = []
	let at = 0
	for (let token = pattern.exec(value); token; token = pattern.exec(value)) {
		if (/[^\s,]/.test(value.slice(at, token.index))) throw new Error('无效的 SVG 数字列表')
		at = pattern.lastIndex
		data.push(scalar(Number(token[0])))
	}
	if (value.slice(at).trim()) throw new Error('无效的 SVG 数字列表')
	return data
}
