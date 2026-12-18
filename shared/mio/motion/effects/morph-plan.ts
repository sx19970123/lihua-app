import { gradientPlan, type GradientPlan } from './gradient'
import { parseColor } from '../core/properties'
import type { MorphShape, MorphTextOptions } from '../types'

/** 椭圆中心沿半长为 reach 的水平线段扫过，reach 为零时是普通椭圆。 */
export interface Blob {
	x: number
	y: number
	rx: number
	ry: number
	reach: number
}

export interface Contour {
	at: number
	blobs: Blob[]
	smooth: number
}

/** 跨端共用实际像素坐标。画布上下文留在调用端，不参与原生序列化。 */
export interface MorphPlan {
	from: string
	to: string
	width: number
	height: number
	scale: number
	font: number
	weight: number
	pitch: number
	color: number
	fill?: GradientPlan
	fade: boolean
	via: Contour[]
}

const MAX_PIXELS = 160000

/** 数字用固定字位，避免连写、字距和换行发生变化。 */
export function fitsDigits(text: string, count: number) {
	return typeof text === 'string' && text.length === count && /^[0-9]{1,12}$/.test(text)
}

/** 将预设和调用方给出的相对尺寸统一编译为像素图元。 */
function contour(plan: MorphPlan, at: number, shape: MorphShape): Contour {
	const { width, height, font, pitch } = plan
	const count = plan.from.length
	const run = pitch * count
	const center = width / 2, y = height / 2
	if (shape === 'capsule') {
		const r = font * .19
		return { at, smooth: 0, blobs: [{ x: center, y, rx: r, ry: r, reach: run / 2 - r }] }
	}
	if (shape === 'liquid' || shape === 'dots') {
		const join = shape === 'liquid'
		const rx = join ? pitch * .53 : font * .23
		const ry = join ? font * .28 : rx
		const blobs = Array.from({ length: count }, (_, i) =>
			({ x: center + (i - (count - 1) / 2) * pitch, y, rx, ry, reach: 0 }))
		return { at, blobs, smooth: join ? font * .14 : 0 }
	}
	if (!shape || !Array.isArray(shape.ellipses) || !shape.ellipses.length || shape.ellipses.length > 16) {
		throw new RangeError('自定义中间形态需要 1 到 16 个椭圆')
	}
	const smoothness = shape.smoothness ?? .12
	if (!Number.isFinite(smoothness) || smoothness < 0 || smoothness > 1) throw new RangeError('融合宽度须在 0 到 1 之间')
	const blobs = shape.ellipses.map(({ x, y, radiusX, radiusY }) => {
		if (![x, y, radiusX, radiusY].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1 ||
			radiusX <= 0 || radiusY <= 0 || radiusX > 1 || radiusY > 1) throw new RangeError('请检查椭圆中心和半径')
		const rx = radiusX * run, ry = radiusY * font
		if (rx < .5 || ry < .5) throw new RangeError('椭圆直径须至少占一个像素')
		return { x: center + (x - .5) * run, y: height / 2 + (y - .5) * font, rx, ry, reach: 0 }
	})
	return { at, blobs, smooth: smoothness * font }
}

/** 不支持的文案或过小的窗口交回宿主显示。配置错误在取得绘制权前抛出。 */
export function morphPlan(options: MorphTextOptions): MorphPlan | string {
	const { from, to, width, height, fontSize, fontWeight = 700, effect = 'liquid', fill, via } = options
	if (typeof from !== 'string' || !fitsDigits(from, from.length) || !fitsDigits(to, from.length)) {
		return '文字融合支持 1 到 12 位等长数字，显示目标文字'
	}
	const ratio = options.pixelRatio ?? 2
	if (![width, height, fontSize, ratio].every(n => Number.isFinite(n) && n > 0) ||
		![400, 500, 600, 700].includes(fontWeight)) throw new RangeError('请检查文字绘制区域、像素比、字号与字重')
	if (effect !== 'liquid' && effect !== 'crossfade') throw new RangeError('未知的文字融合方式')
	if (effect === 'crossfade' && via !== undefined) throw new RangeError('交叉淡化无需中间轮廓')
	if (width < fontSize * .7 * from.length || height < fontSize) return '绘制区域不足，显示目标文字'
	// 限制离屏缓冲与中间形态的总成本，尺寸取整后保持居中。
	const scale = Math.min(ratio, 4, 1024 / width, 512 / height, Math.sqrt(MAX_PIXELS / (width * height)))
	const font = fontSize * scale
	if (font < 6) return '字形像素不足，显示目标文字'
	const plan: MorphPlan = {
		from, to, scale, width: Math.floor(width * scale), height: Math.floor(height * scale),
		font, weight: fontWeight, pitch: font * .7, color: parseColor(options.color ?? '#000'),
		fade: effect === 'crossfade' || (from === to && via === undefined), via: []
	}
	if (fill) {
		if (fill.colors.length > 16) throw new RangeError('文字渐变最多支持 16 个色标')
		plan.fill = gradientPlan('text', fill, fill.to)
	}
	if (!plan.fade) {
		const stops = Array.isArray(via) ? via : [{ at: .5, shape: via ?? 'liquid' }]
		if (stops.length > 6) throw new RangeError('中间形态最多支持 6 个')
		let last = 0
		for (const stop of stops) {
			if (!Number.isFinite(stop.at) || stop.at <= last || stop.at >= 1) {
				throw new RangeError('中间形态的 at 须在 0 和 1 之间严格递增')
			}
			plan.via.push(contour(plan, stop.at, stop.shape))
			last = stop.at
		}
	}
	return plan
}
