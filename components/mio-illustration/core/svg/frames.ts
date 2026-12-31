import { scalar } from './model'
import { defaults, identity, multiply } from './style'
import type { Track } from './animation'

export interface Layer {
	style: Record<string, number[]>
	tracks: Track[]
}

export interface Budget {
	frames: number
	work: number
}

/** 组内继承画笔属性。变换和组透明度逐级累积，子节点可以重设自己的画笔。 */
function paint(layers: Layer[], factor: number, time: number, left: boolean) {
	let values = defaults
	for (const layer of layers) {
		const next = { ...values, transform: identity, opacity: [1], ...layer.style } as Record<string, number[]>
		for (const track of layer.tracks) next[track.name] = track.sample(time, left, next[track.name])
		next.transform = multiply(values.transform, next.transform)
		next.opacity = [values.opacity[0] * next.opacity[0]]
		values = next
	}
	const { transform, fill, stroke, opacity } = values
	return [time, ...transform,
		fill[0], fill[1], fill[2], fill[3] * opacity[0] * values['fill-opacity'][0],
		stroke[0], stroke[1], stroke[2], stroke[3] * opacity[0] * values['stroke-opacity'][0],
		Math.max(0, values['stroke-width'][0]), values['stroke-dashoffset'][0] * factor]
}

/** 线性段只保留两端。对缓动、旋转等非线性段按误差细分，精度与素材时长、设备帧率无关。 */
function accurate(from: number[], to: number[], probe: number[], fraction: number) {
	for (let i = 1; i < probe.length; i++) {
		const limit = i <= 4 ? .0001 : i === 10 || i === 14 ? .001 : i === 16 ? .03 : .01
		if (Math.abs(from[i] + (to[i] - from[i]) * fraction - probe[i]) > limit) return false
	}
	return true
}

/** 只在加载时展开时间轴。所有后端都能二分定位，跳转无需从头重放。 */
export function frames(layers: Layer[], factor: number, duration: number, budget: Budget) {
	const times = new Set([0])
	// 复杂度按完整层级计，采样只合成带样式或动画的层。
	const sampled: Layer[] = []
	let cost = layers.length
	for (const layer of layers) {
		if (!layer.tracks.length && !Object.keys(layer.style).length) continue
		sampled.push(layer)
		cost += layer.tracks.length
		for (const track of layer.tracks) {
			const knots = track.knots(duration)
			budget.work -= knots.length
			if (budget.work < 0) throw new Error('SVG 动画过于复杂')
			for (const knot of knots) times.add(knot)
		}
	}
	const result: number[][] = []
	/** 避免多层动画和超长列表在分配原生资源之前耗尽内存。 */
	function sample(time: number, left = false) {
		budget.work -= cost
		if (budget.work < 0) throw new Error('SVG 动画过于复杂')
		return paint(sampled, factor, time, left)
	}
	/** 仅压缩提交给平台的数值，采样保持完整精度。 */
	function append(frame: number[]) {
		if (--budget.frames < 0) throw new Error('SVG 动画帧过多')
		result.push(frame.map((v, i) => i === 0 ? v : Math.round(scalar(v) * 1e6) / 1e6))
	}
	/** 中点可能正好落在对称 S 曲线的弦上，同时检查两个四分点。 */
	function segment(a: number[], b: number[], depth: number) {
		const dt = b[0] - a[0]
		if (depth < 10 && dt > .001) {
			const mid = sample(a[0] + dt / 2)
			if (!accurate(a, b, mid, .5) || !accurate(a, b, sample(a[0] + dt * .25), .25)
				|| !accurate(a, b, sample(a[0] + dt * .75), .75)) {
				segment(a, mid, depth + 1)
				segment(mid, b, depth + 1)
				return
			}
		}
		append(b)
	}

	let start = sample(0)
	append(start)
	for (const time of Array.from(times).sort((a, b) => a - b)) {
		if (time === 0) continue
		const last = sample(time, true)
		segment(start, last, 0)
		start = sample(time)
		if (start.some((v, i) => Math.abs(v - last[i]) > 1e-7)) append(start)
	}
	return result
}
