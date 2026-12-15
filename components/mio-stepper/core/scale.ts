/** 保留起点和步长的小数位，展开科学计数法的指数。 */
function decimals(value: number): number {
	const [base, exponent] = String(value).split('e')
	return Math.max(0, (base.split('.')[1]?.length ?? 0) - Number(exponent ?? 0))
}

/** 仅当短十进制与原数相差浮点尾差时采用它。小步长下进一步限制修正幅度。 */
function cleanDecimal(value: number, step = Math.abs(value)): number {
	if (Number.isInteger(value)) return value
	const short = Number(value.toPrecision(12))
	const error = Math.min(2 * Number.EPSILON * Math.abs(value), step * 1e-9)
	return Math.abs(short - value) <= error ? short : value
}

/** 原位编辑使用十进制文本，避免小数在进入输入框时变成指数形式。 */
export function stepperText(value: number, step?: number) {
	value = cleanDecimal(value, step)
	const [base, exponent] = String(Math.abs(value)).split('e')
	if (exponent == null) return String(value)
	const digits = base.replace('.', '')
	const point = 1 + Number(exponent)
	const text = point < 1 ? '0.' + '0'.repeat(-point) + digits : digits.padEnd(point, '0')
	return value < 0 ? '-' + text : text
}

/** 外部赋值、按钮和输入框共用从 min 起算的刻度，末段不足一步也能到达 max。 */
export function createStepperScale(props: { min?: number, max?: number, step?: number }) {
	const min = Number.isFinite(props.min) ? props.min! : 0
	const upper = Number.isFinite(props.max) ? props.max! : Number.MAX_SAFE_INTEGER
	const step = Number.isFinite(props.step) && props.step! > 0 ? cleanDecimal(props.step!) : 1
	// 计算档位用校正后的起点，返回值仍受原始上下限约束。
	const origin = cleanDecimal(min, step)
	const max = Math.max(min, Math.min(upper, cleanDecimal(upper, step)))
	const precision = Math.max(decimals(origin), decimals(step))

	/** 每次从原点按档位还原，避免长按累加小数误差。 */
	function tick(index: number): number {
		if (index <= 0) return min
		const value = origin + index * step
		const rounded = precision > 100 ? value : Number(value.toFixed(precision))
		return Math.max(min, Math.min(max, rounded || 0))
	}

	/** 比较相邻刻度的实际距离，正好居中时取较大值。 */
	function snap(value: number): number {
		if (!Number.isFinite(value) || value <= min) return min
		if (value >= max) return max
		const index = Math.floor((value - origin) / step)
		if (!Number.isSafeInteger(index)) return value
		const lower = tick(index)
		const higher = tick(index + 1)
		if (value <= lower) return lower
		if (value >= higher) return higher
		const gap = higher - lower
		// 只按这两个刻度的量级补偿尾差，远处的上限不参与计算。
		const error = Number.EPSILON * Math.max(Math.abs(lower), Math.abs(higher))
		return value - lower >= gap / 2 - error ? higher : lower
	}

	/** 从上限回退时，先回到严格小于上限的最后一个完整刻度。 */
	function move(value: number, direction: -1 | 1): number {
		const current = snap(value)
		if (direction > 0 ? current === max : current === min) return current
		const index = Math.round((current - origin) / step)
		if (!Number.isSafeInteger(index)) return Math.max(min, Math.min(max, current + direction * step))
		if (current === max) {
			const last = tick(index)
			if (last < max) return last
		}
		return tick(index + direction)
	}

	/** 只提交完整的十进制数字，清空或输入无效时恢复上次有效值。 */
	function parse(text: string, previous: number): number {
		const input = text.trim()
		const value = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) ? Number(input) : NaN
		return snap(Number.isFinite(value) ? value : previous)
	}

	return { min, max, step, precision, snap, move, parse }
}
