import { curveFor } from '@/shared/mio/motion/core/easing'
import { numbers, scalar, type SvgElement } from './model'
import { defaults, matrix, multiply, property, transformArgs } from './style'
import { isAnimation } from './xml'

export interface Track {
	name: string
	end: number
	infinite: boolean
	knots(until: number): number[]
	sample(time: number, left: boolean, base: number[]): number[]
}

/** 对齐十进制时间边界，使 100ms + 200ms 与 seek(0.3) 精确落在同一帧。 */
function instant(value: number) {
	return Math.round(value * 1e12) / 1e12
}

const timePattern = /^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)?$/

/** 时间以秒存储，支持设计工具常用的毫秒和秒。 */
function seconds(value: string) {
	const match = timePattern.exec(value)
	if (!match) throw new Error('需要以秒或毫秒指定 SVG 时间')
	return instant(scalar(Number(match[1]) / (match[2] === 'ms' ? 1000 : 1)))
}

/** 分号后的空白和末尾分号在 SVG 导出文件中很常见。 */
function list(value: string) {
	const parts = value.replace(/;\s*$/, '').split(';').map(v => v.trim())
	if (parts.length > 1024 || parts.includes('')) throw new Error('SVG 关键帧列表无效或过长')
	return parts
}

/** 无法插值的属性、相对动画和事件触发的时间轴改用静态图。数值与资源上限仍由编译器校验。 */
function playable(node: SvgElement) {
	const p = node.attrs
	const transform = node.tag === 'animateTransform'
	if (transform) {
		if (p.attributeName !== 'transform' || !/^(translate|scale|rotate|skewX|skewY|matrix)$/.test(p.type)
			|| (!p.values && !p.from)) return false
	} else if (node.tag !== 'animate' || p.attributeName === 'transform'
		|| !Object.prototype.hasOwnProperty.call(defaults, p.attributeName)) return false
	return !p.href && !p['xlink:href'] && !p.by && !p.end && !p.repeatDur && p.accumulate !== 'sum'
		&& (transform || p.additive !== 'sum') && p.calcMode !== 'paced'
		&& timePattern.test(p.begin ?? '0') && timePattern.test(p.dur)
}

/** 整份插画共用一种呈现方式，避免一部分图层停在原点，另一部分仍在播放。 */
export function timelineKind(node: SvgElement): 'none' | 'play' | 'still' {
	if (isAnimation(node.tag)) return playable(node) ? 'play' : 'still'
	let kind: 'none' | 'play' = 'none'
	for (const child of node.children) {
		const next = timelineKind(child)
		if (next === 'still') return next
		if (next === 'play') kind = next
	}
	return kind
}

/** 给每个阶段保留精确的端点，避免跨越开始、重复或离散帧时提前渐变。 */
export function animation(node: SvgElement): Track {
	const p = node.attrs
	const type = node.tag === 'animateTransform' ? p.type : ''
	const name = p.attributeName
	const begin = seconds(p.begin ?? '0')
	const duration = seconds(p.dur ?? '')
	const infinite = p.repeatCount === 'indefinite'
	const repeats = infinite ? 1 : Number(p.repeatCount ?? 1)
	if (duration <= 0 || begin < 0 || !Number.isInteger(repeats) || repeats < 1 || repeats > 512) {
		throw new Error('SVG 起点、时长或重复次数无效')
	}
	const end = instant(begin + duration * repeats)
	if (end <= begin || end > 3600) throw new Error('SVG 时间超出范围')
	const mode = p.calcMode ?? 'linear'
	const discrete = mode === 'discrete'
	if (!discrete && mode !== 'linear' && mode !== 'spline') throw new Error('无效的 SVG calcMode')
	if (!p.values && !p.to) throw new Error('SVG 动画缺少关键帧')
	const values = (p.values ? list(p.values) : [p.from, p.to]).map(value => {
		if (value == null) return null
		return type ? transformArgs(type, numbers(value)) : property(name, value)
	})
	const n = values.length
	const keys = p.keyTimes ? list(p.keyTimes).map(Number) : values.map((_, i) => i / Math.max(1, discrete ? n : n - 1))
	if (n * repeats > 4096 || keys.length !== n || keys[0] !== 0 || (n > 1 && !discrete && keys[n - 1] !== 1)
		|| keys.some((v, i) => !Number.isFinite(v) || v > 1 || (i > 0 && v < keys[i - 1]))) {
		throw new Error('SVG keyTimes 与关键帧不匹配')
	}
	const curves = mode !== 'spline' ? [] : list(p.keySplines ?? '').map(spec => {
		const points = numbers(spec)
		if (points.length !== 4 || points.some(v => v < 0 || v > 1)) throw new Error('SVG keySplines 控制点无效')
		return curveFor([points[0], points[1], points[2], points[3]], 0)
	})
	if (mode === 'spline' && curves.length !== n - 1) throw new Error('SVG keySplines 数量不匹配')
	// 整圈旋转的首尾矩阵相同，多圈时连四分点也可能相同。先按角度切段，再按矩阵误差细分。
	const stops = keys.slice()
	if (type === 'rotate' && !discrete) {
		for (let i = 1; i < n; i++) {
			const count = Math.ceil(Math.abs(values[i]![0] - values[i-1]![0]) / 180)
			if (stops.length + count > 4097) throw new Error('SVG 旋转圈数过多')
			for (let j = 1; j < count; j++) stops.push(keys[i-1] + (keys[i] - keys[i-1]) * j / count)
		}
	}
	let limit = end
	const points: number[] = []

	/** 以整份文件的时长为界，较短的无限轨道在这一轮内也要重复。组内图形共享同一组分段点。 */
	function knots(until: number) {
		if (points.length) return points
		limit = infinite ? until : end
		const count = infinite ? Math.ceil((limit - begin) / duration) : repeats
		if (count * stops.length > 4096) throw new Error('SVG 重复关键帧过多')
		for (let i = 0; i < count; i++) {
			for (const key of stops) {
				const time = instant(begin + (i + key) * duration)
				if (time < limit) points.push(time)
			}
		}
		points.push(limit)
		return points
	}

	/** 左极限用上一段的终值。同一秒的右值可以立即切回底图或开始下一轮。 */
	function sample(time: number, left: boolean, base: number[]) {
		if (time < begin || (left && time === begin)) return base
		const done = time > limit || (!left && time === limit)
		if (done && !infinite && p.fill !== 'freeze') return base
		const iteration = (time - begin) / duration
		const nearest = Math.round(iteration)
		const edge = Math.abs(iteration - nearest) < 1e-9
		let progress = iteration - Math.floor(iteration)
		if (done && !infinite) progress = 1
		else if (edge) progress = left || done ? 1 : 0
		let lo = 0, hi = n
		while (lo + 1 < hi) {
			const mid = (lo + hi) >> 1
			if (keys[mid] < progress + (left && !done ? -1e-9 : 1e-9)) lo = mid
			else hi = mid
		}
		let value = values[lo] ?? base
		if (hi < n && !discrete) {
			const next = values[hi]!
			const fraction = Math.max(0, Math.min(1, (progress - keys[lo]) / (keys[hi] - keys[lo] || 1)))
			const t = curves[lo]?.at(fraction) ?? fraction
			value = value.map((v, i) => v + (next[i] - v) * t)
		}
		if (!type) return value
		const transform = matrix(type, value)
		return p.additive === 'sum' ? multiply(base, transform) : transform
	}
	return { name, end, infinite, knots, sample }
}
