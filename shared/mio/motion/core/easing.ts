import type { Bezier, Ease, Spring } from '../types'

/** 可直接提交给系统的曲线保留控制点，弹簧按同一份解析解在端点之间取样。 */
export interface Curve {
	bezier: Bezier | null
	/** 非贝塞尔曲线交给平台执行时的编号和参数。 */
	parameters?: number[]
	/** 曲线已知的归一化初速，每秒。 */
	initialVelocity?: number
	at(t: number): number
}

export const linear: Curve = { bezier: [0, 0, 1, 1], at: t => t }
const presets = {
	ease: [.25, .1, .25, 1],
	'ease-in': [.42, 0, 1, 1],
	'ease-out': [0, 0, .58, 1],
	'ease-in-out': [.42, 0, .58, 1],
	outCubic: [1 / 3, 1, 2 / 3, 1]
} as const

function cubic(t: number, first: number, second: number): number {
	const u = 1 - t
	return 3 * u * u * t * first + 3 * u * t * t * second + t * t * t
}

/** 用时间横坐标反求曲线参数。斜率接近 0 时以二分保证端点稳定。 */
function parameter(progress: number, x1: number, x2: number) {
	let lo = 0, hi = 1, t = progress
	for (let i = 0; i < 18; i++) {
		const delta = cubic(t, x1, x2) - progress
		if (Math.abs(delta) < 1e-7) break
		if (delta < 0) lo = t
		else hi = t
		const u = 1 - t
		const slope = 3 * (u * u * x1 + 2 * u * t * (x2 - x1) + t * t * (1 - x2))
		const next = t - delta / slope
		t = next > lo && next < hi ? next : (lo + hi) / 2
	}
	return t
}

/** 从当前时间切开三次贝塞尔曲线，把右半段归一化到新的起点与终点。 */
export function remainingBezier([x1, y1, x2, y2]: Bezier, progress: number): Bezier | null {
	const t = parameter(progress, x1, x2)
	const u = 1 - t
	const x = cubic(t, x1, x2), y = cubic(t, y1, y2)
	if (1 - x < 1e-7 || Math.abs(1 - y) < 1e-7) return null
	const a = (u * u * x1 + 2 * u * t * x2 + t * t - x) / (1 - x)
	const b = (u * u * y1 + 2 * u * t * y2 + t * t - y) / (1 - y)
	const c = (u * x2 + t - x) / (1 - x)
	const d = (u * y2 + t - y) / (1 - y)
	return [Math.min(1, Math.max(0, a)), b, Math.min(1, Math.max(0, c)), d]
}

function bezier(points: Bezier): Curve {
	const [x1, y1, x2, y2] = points
	if (points.length !== 4 || !points.every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
		throw new RangeError('贝塞尔控制点须为四个有限数，横坐标在 0 到 1 之间')
	}
	if (x1 === y1 && x2 === y2) return linear
	return {
		bezier: [x1, y1, x2, y2],
		at: progress => cubic(parameter(progress, x1, x2), y1, y2)
	}
}

function spring({ stiffness, damping, velocity = 0 }: Spring, duration: number): Curve {
	if (![stiffness, damping, velocity].every(Number.isFinite) || stiffness <= 0 || damping < 0) {
		throw new RangeError('弹簧刚度须为正数，阻尼须非负，速度须为有限数')
	}
	const decay = damping / 2
	const delta = stiffness - decay * decay
	const omega = Math.sqrt(Math.abs(delta))
	const bias = velocity - decay
	function displacement(s: number) {
		if (omega < 1e-5) return (bias * s - 1) * Math.exp(-decay * s)
		if (delta > 0) {
			const a = omega * s
			return (bias * Math.sin(a) / omega - Math.cos(a)) * Math.exp(-decay * s)
		}
		const slow = Math.exp((-decay + omega) * s)
		const fast = Math.exp((-decay - omega) * s)
		return (bias / omega * (slow - fast) - slow - fast) / 2
	}
	return {
		bezier: null,
		parameters: [2, stiffness, damping, velocity],
		initialVelocity: velocity,
		at(t) {
			if (t <= 0 || t >= 1) return t
			const error = displacement(t * duration / 1000)
			// 显式指定的时长可能短于自然停稳时间。末段平滑消除剩余位移，衔接处速度连续。
			if (t <= .8) return 1 + error
			const u = (1 - t) * 5
			return 1 + error * u * u * (3 - 2 * u)
		}
	}
}

export function curveFor(ease: Ease = 'ease-out', duration: number): Curve {
	if (ease === 'linear') return linear
	if (typeof ease === 'string') {
		if (!Object.prototype.hasOwnProperty.call(presets, ease)) throw new RangeError('无法识别的缓动 ' + ease)
		return bezier(presets[ease])
	}
	return 'stiffness' in ease ? spring(ease, duration) : bezier(ease)
}
