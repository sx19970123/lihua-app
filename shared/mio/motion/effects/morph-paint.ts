import { gradientPose, type GradientPose } from './gradient'
import type { MorphPlan } from './morph-plan'
import { interpolate } from '../core/properties'

/** 带小数边界的滑动窗口。窗口外保持透明，半径变化时避免整像素跳变。 */
function box(source: Float32Array, result: Float32Array, width: number, height: number, radius: number) {
	const r = Math.floor(radius), part = radius - r
	const weight = 1 / (2 * radius + 1)
	for (let y = 0; y < height; y++) {
		const start = y * width
		let sum = 0
		for (let x = 0; x <= r && x < width; x++) sum += source[start + x]
		// 写出时转置，下一遍沿另一轴连续读取。
		for (let x = 0; x < width; x++) {
			const left = x - r, right = x + r + 1
			const entering = right < width ? source[start + right] : 0
			const trailing = left > 0 ? source[start + left - 1] : 0
			result[x * height + y] = (sum + part * (trailing + entering)) * weight
			sum += entering - (left >= 0 ? source[start + left] : 0)
		}
	}
}

/** 三次可分离方框滤波近似高斯虚化，工作量与半径无关。 */
export function soften(plane: Float32Array, work: Float32Array, width: number, height: number, sigma: number) {
	const radius = Math.sqrt(sigma * sigma + .25) - .5
	for (let i = 0; i < 3; i++) {
		box(plane, work, width, height, radius)
		box(work, plane, height, width, radius)
	}
}

/** 按 CSS 角度投影到线性渐变。色标只在更新色表时遍历。 */
function tint(frame: GradientPose, table: Uint32Array, pixels: Uint8ClampedArray, width: number, height: number) {
	const { colors, stops } = frame
	let stop = 0
	for (let i = 0; i < table.length; i++) {
		const t = i / (table.length - 1)
		while (stop < stops.length && t >= stops[stop]) stop++
		table[i] = !stop ? colors[0] : stop === stops.length ? colors[stop - 1]
			: interpolate('color', colors[stop - 1], colors[stop], (t - stops[stop - 1]) / (stops[stop] - stops[stop - 1]))
	}
	const angle = (frame.angle % 360) * Math.PI / 180
	const dx = Math.sin(angle), dy = -Math.cos(angle)
	const span = Math.abs(dx) * width + Math.abs(dy) * height
	const step = dx / span
	for (let y = 0; y < height; y++) {
		const base = .5 - frame.position + ((.5 - width / 2) * dx + (y + .5 - height / 2) * dy) / span
		for (let x = 0; x < width; x++) {
			const offset = .5 + (base + x * step) / frame.width
			const color = table[Math.round(Math.min(1, Math.max(0, offset)) * (table.length - 1))]
			const p = (y * width + x) * 4
			pixels[p] = color >>> 24
			pixels[p + 1] = (color >>> 16) & 255
			pixels[p + 2] = (color >>> 8) & 255
			pixels[p + 3] = color & 255
		}
	}
}

/** 只虚化字形前景。纯色只处理透明度，渐变在预乘透明度后逐通道滤波。 */
export function foreground(plan: MorphPlan, pixels: Uint8ClampedArray) {
	const { width, height, color, fill } = plan
	const count = width * height
	const table = new Uint32Array(512)
	let work: Float32Array | undefined, opacity: Float32Array | undefined, channel: Float32Array | undefined
	if (!fill) {
		for (let i = 0; i < pixels.length; i += 4) {
			pixels[i] = color >>> 24
			pixels[i + 1] = (color >>> 16) & 255
			pixels[i + 2] = (color >>> 8) & 255
		}
	}

	return (alpha: Uint8ClampedArray, value: number, blur: number) => {
		if (fill) tint(gradientPose(fill, value), table, pixels, width, height)
		const solid = (color & 255) / 255
		if (blur === 0) {
			for (let i = 0; i < count; i++) {
				const p = i * 4 + 3
				pixels[p] = alpha[i] * (fill ? pixels[p] / 255 : solid)
			}
			return
		}
		const sigma = blur * plan.scale
		work ??= new Float32Array(count)
		opacity ??= new Float32Array(count)
		for (let i = 0; i < count; i++) opacity[i] = alpha[i] * (fill ? pixels[i * 4 + 3] / 255 : solid)
		soften(opacity, work, width, height, sigma)
		if (fill) {
			channel ??= new Float32Array(count)
			for (let c = 0; c < 3; c++) {
				for (let i = 0; i < count; i++) channel[i] = pixels[i * 4 + c] * alpha[i] * pixels[i * 4 + 3] / 255
				soften(channel, work, width, height, sigma)
				for (let i = 0; i < count; i++) pixels[i * 4 + c] = opacity[i] > .5 ? channel[i] / opacity[i] : 0
			}
		}
		for (let i = 0; i < count; i++) pixels[i * 4 + 3] = opacity[i]
	}
}
