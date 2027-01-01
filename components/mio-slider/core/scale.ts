import type { SliderProps, SliderValue } from '../types'

export const MAX_STOP_INTERVALS = 256

/** 仅在对外读写时排序，保持两颗把手在视图中的层级不变。 */
export function sliderValue(values: number[]): SliderValue {
	const [a, b] = values
	return values.length === 1 ? a : a <= b ? [a, b] : [b, a]
}

/** 父级回传的新数组按端点比较，不依赖引用是否相同。 */
export function sameValue(a: SliderValue, b: SliderValue): boolean {
	return Array.isArray(a) && Array.isArray(b) ? a[0] === b[0] && a[1] === b[1] : a === b
}

/** 计算步长与起点需要保留的小数位，兼容科学计数法。 */
function decimals(value: number): number {
	const [base, exp] = String(value).split('e')
	return Math.max(0, (base.split('.')[1]?.length ?? 0) - Number(exp ?? 0))
}

/** 数轴始终从 min 到 max，方向只影响位置换算。 */
export function createScale(props: SliderProps) {
	const min = Number.isFinite(props.min) ? props.min! : 0
	const upper = Number.isFinite(props.max) ? props.max! : 100
	const max = upper > min && Number.isFinite(upper - min) ? upper : min
	const span = max - min
	const step = Number.isFinite(props.step) && props.step! > 0 ? props.step! : 1
	const precision = Math.min(100, Math.max(decimals(min), decimals(step)))
	const flipped = !!props.vertical !== !!props.reverse
	const range = props.mode === 'range'
	// 反向换算 1 - ratio 的尾差会随整个数轴放大。只补偿浮点误差，最多放宽当前格的十亿分之一。
	const error = 2 * Number.EPSILON * Math.max(span, Math.abs(min), Math.abs(max))
	const tolerance = (gap: number) => Math.min(error, gap * 1e-9)
	const bias = tolerance(step) / step
	// 非零起点相减也会引入尾差。原生分档和自绘刻度共用等分判定，保留真正不足一步的末段。
	const nearest = Math.round(span / step)
	const fullSteps = Number.isSafeInteger(nearest) && Math.abs(span - nearest * step) <= tolerance(step) ? nearest : 0

	/** 以 min 为原点，末段不足一步时按两个实际端点就近取值。 */
	function snap(value: number): number {
		if (!Number.isFinite(value) || value <= min) return min
		if (value >= max) return max
		const n = (value - min) / step
		if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) return value
		const tick = min + Math.round(n + bias) * step
		const rounded = precision ? Number(tick.toFixed(precision)) : tick
		const remaining = max - rounded
		if (remaining <= 0 || value - rounded >= remaining / 2 - tolerance(remaining)) return max
		return Math.max(min, rounded)
	}

	/** 未绑定时单值从起点开始，双把手默认选中完整区间。 */
	function read(value?: SliderValue): number[] {
		const a = snap((Array.isArray(value) ? value[0] : value) ?? min)
		if (!range) return [a]
		const b = snap(Array.isArray(value) ? value[1] ?? max : max)
		return a <= b ? [a, b] : [b, a]
	}

	/** 相对轨道左端或顶端的占比。 */
	function ratio(value: number): number {
		const t = span > 0 ? (value - min) / span : 0
		return flipped ? 1 - t : t
	}

	/** 将拖动或点选的坐标吸附到数轴。 */
	function at(ratio: number): number {
		const t = flipped ? 1 - ratio : ratio
		return t <= 0 ? min : t >= 1 ? max : snap(min + t * span)
	}

	/** 过密的刻度不绘制，避免极小步长产生大量节点。 */
	function stops(length: number): number[] {
		const count = fullSteps || Math.ceil(span / step)
		if (count > Math.min(MAX_STOP_INTERVALS, length / 6)) return []
		const result: number[] = []
		for (let i = 1; i < count; i++) {
			const value = snap(min + i * step)
			if (value > min && value < max) result.push(value)
		}
		return result
	}

	return { min, max, step, fullSteps, snap, read, at, ratio, stops }
}
