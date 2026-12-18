import type { Contour, MorphPlan } from './morph-plan'

export interface GlyphField {
	alpha: Uint8ClampedArray
	distance?: Float32Array
}

/** 一维平方距离变换。保留下包络上的抛物线和分界点，每个采样点最多进出一次。 */
function distanceLine(data: Float32Array, offset: number, stride: number, length: number,
	row: Float32Array, indices: Int32Array, cuts: Float64Array) {
	let k = 0
	indices[0] = 0
	cuts[0] = -Infinity
	cuts[1] = Infinity
	row[0] = data[offset]
	for (let i = 1; i < length; i++) {
		row[i] = data[offset + i * stride]
		let cut: number
		while (true) {
			const j = indices[k]
			cut = (row[i] - row[j] + i * i - j * j) / (2 * (i - j))
			if (cut > cuts[k]) break
			k--
		}
		indices[++k] = i
		cuts[k] = cut
		cuts[k + 1] = Infinity
	}
	k = 0
	for (let i = 0; i < length; i++) {
		while (cuts[k + 1] < i) k++
		const j = indices[k]
		data[offset + i * stride] = row[j] + (i - j) * (i - j)
	}
}

/** 分别求内外距离。保留字形本身的灰阶边缘，让两端与原始像素一致。 */
export function signedDistance(alpha: Uint8ClampedArray, width: number, height: number) {
	const length = Math.max(width, height)
	const row = new Float32Array(length), indices = new Int32Array(length), cuts = new Float64Array(length + 1)
	const outside = new Float32Array(alpha.length), inside = new Float32Array(alpha.length)
	for (let i = 0; i < alpha.length; i++) {
		const a = alpha[i]
		const offset = .5 - a / 255
		outside[i] = a === 0 ? 1e7 : Math.max(0, offset) ** 2
		inside[i] = a === 255 ? 1e7 : Math.min(0, offset) ** 2
	}
	for (const grid of [outside, inside]) {
		for (let y = 0; y < height; y++) distanceLine(grid, y * width, 1, width, row, indices, cuts)
		for (let x = 0; x < width; x++) distanceLine(grid, x, width, height, row, indices, cuts)
	}
	for (let i = 0; i < alpha.length; i++) outside[i] = Math.sqrt(outside[i]) - Math.sqrt(inside[i])
	return outside
}

/** 平滑并集只作用在相邻图元接近的区域，分离后的边缘保持原有大小。 */
export function shapeField({ width, height }: MorphPlan, { blobs, smooth }: Contour): GlyphField {
	const distance = new Float32Array(width * height)
	const alpha = new Uint8ClampedArray(distance.length)
	distance.fill(1e6)
	for (const { x, y, rx, ry, reach } of blobs) {
		const unit = Math.min(rx, ry)
		for (let j = 0; j < height; j++) {
			const dy = (j + .5 - y) / ry
			for (let i = 0; i < width; i++) {
				const dx = Math.max(0, Math.abs(i + .5 - x) - reach) / rx
				const next = (Math.sqrt(dx * dx + dy * dy) - 1) * unit
				const index = j * width + i
				const previous = distance[index]
				const overlap = Math.max(0, smooth - Math.abs(previous - next))
				distance[index] = Math.min(previous, next) - (overlap ? overlap * overlap / (4 * smooth) : 0)
			}
		}
	}
	for (let i = 0; i < alpha.length; i++) alpha[i] = (.5 - distance[i]) * 255
	return { alpha, distance }
}

/** 复用输出缓冲。只有换目标时才另外保存当前的连续距离场。 */
export function blendFields(plan: MorphPlan, fields: GlyphField[], value: number,
	alpha: Uint8ClampedArray, capture?: Float32Array) {
	let index = 0
	while (index < plan.via.length && plan.via[index].at < value) index++
	const a = fields[index], b = fields[index + 1]
	const start = index ? plan.via[index - 1].at : 0
	const end = plan.via[index]?.at ?? 1
	const u = (value - start) / (end - start)
	if (u <= 0 || u >= 1) {
		const frame = u <= 0 ? a : b
		alpha.set(frame.alpha)
		if (capture && frame.distance) capture.set(frame.distance)
		return
	}
	if (plan.fade) {
		for (let i = 0; i < alpha.length; i++) alpha[i] = a.alpha[i] * (1 - u) + b.alpha[i] * u
		return
	}
	const left = a.distance!, right = b.distance!
	const t = plan.via.length ? u * u * (3 - 2 * u) : u
	const swell = plan.font * .1 * t * (1 - t)
	for (let i = 0; i < alpha.length; i++) {
		const d = left[i] * (1 - t) + right[i] * t - swell
		if (capture) capture[i] = d
		alpha[i] = (.5 - d) * 255
	}
}
