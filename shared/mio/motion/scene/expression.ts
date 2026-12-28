import { parseColor } from '../core/properties'
import type { MotionColor, MotionCondition, MotionExpression, MotionOperand, MotionValue } from '../types'

type Operand = MotionOperand | MotionCondition
type MathOp = 'add' | 'sub' | 'mul' | 'div' | 'hypot'
type Comparison = 'lt' | 'lte' | 'gt' | 'gte' | 'eq'
type Operation = MathOp | Comparison | 'abs' | 'clamp' | 'map' | 'and' | 'or' | 'when' | 'step'
interface Formula {
	op: Operation
	args: Operand[]
	input?: number[]
	output?: number[]
}

// 表达式只能引用已创建的输入和表达式。依赖保存在内部，调用方不能改写边或构造环。
const formulas = new WeakMap<MotionExpression | MotionCondition, Formula>()
const mixes = new WeakMap<MotionColor, { colors: [number, number], progress: MotionOperand }>()

export function mixColor(from: string, to: string, progress: MotionOperand): MotionColor {
	const result: MotionColor = Object.freeze({ kind: 'motion-color' })
	mixes.set(result, { colors: [parseColor(from), parseColor(to)], progress: number(progress) })
	return result
}

export function colorFormula(value: string | MotionColor) {
	if (typeof value === 'string') {
		const color = parseColor(value)
		return { colors: [color, color] as [number, number], progress: 0 }
	}
	const formula = mixes.get(value)
	if (!formula) throw new TypeError('不支持的颜色绑定，请使用十六进制颜色或 mixColor')
	return formula
}

export function finite(value: number) {
	if (!Number.isFinite(value)) throw new RangeError('运动值与计算结果须为有限数')
	return value
}

function number(value: MotionOperand): MotionOperand {
	if (typeof value === 'number') return finite(value)
	if (!(value instanceof Expression)) throw new TypeError('需要数值或运动表达式')
	return value
}

function condition(value: MotionCondition): MotionCondition {
	if (!(value instanceof Condition)) throw new TypeError('需要运动条件')
	return value
}

function numeric(formula: Formula): MotionExpression {
	const result = Object.freeze(new Expression())
	formulas.set(result, formula)
	return result
}

function logical(op: Comparison | 'and' | 'or', left: Operand, right: Operand): MotionCondition {
	const result = Object.freeze(new Condition())
	formulas.set(result, { op, args: [left, right] })
	return result
}

class Condition implements MotionCondition {
	and(other: MotionCondition) { return logical('and', this, condition(other)) }
	or(other: MotionCondition) { return logical('or', this, condition(other)) }
}

export function when(test: MotionCondition, yes: MotionOperand, no: MotionOperand) {
	return numeric({ op: 'when', args: [condition(test), number(yes), number(no)] })
}

export class Expression implements MotionExpression {
	add(other: MotionOperand) { return numeric({ op: 'add', args: [this, number(other)] }) }
	sub(other: MotionOperand) { return numeric({ op: 'sub', args: [this, number(other)] }) }
	mul(other: MotionOperand) { return numeric({ op: 'mul', args: [this, number(other)] }) }
	div(other: MotionOperand) { return numeric({ op: 'div', args: [this, number(other)] }) }
	hypot(other: MotionOperand) { return numeric({ op: 'hypot', args: [this, number(other)] }) }
	abs() { return numeric({ op: 'abs', args: [this] }) }
	clamp(min: number, max: number) {
		if (finite(min) > finite(max)) throw new RangeError('限幅下限不得高于上限')
		return numeric({ op: 'clamp', args: [this, min, max] })
	}
	map(input: readonly number[], output: readonly number[]) {
		if (input.length < 2 || input.length !== output.length) throw new RangeError('映射区间须等长且至少两点')
		for (let i = 0; i < input.length; i++) {
			finite(output[i])
			finite(input[i])
			if (i && input[i] <= input[i - 1]) throw new RangeError('映射输入须严格递增')
		}
		return numeric({ op: 'map', args: [this], input: input.slice(), output: output.slice() })
	}
	lt(other: MotionOperand) { return logical('lt', this, number(other)) }
	lte(other: MotionOperand) { return logical('lte', this, number(other)) }
	gt(other: MotionOperand) { return logical('gt', this, number(other)) }
	gte(other: MotionOperand) { return logical('gte', this, number(other)) }
	eq(other: MotionOperand) { return logical('eq', this, number(other)) }
}

function mapped(x: number, input: number[], output: number[]) {
	if (x <= input[0]) return output[0]
	for (let i = 1; i < input.length; i++) {
		if (x >= input[i]) continue
		const t = (x - input[i - 1]) / (input[i] - input[i - 1])
		return output[i - 1] + (output[i] - output[i - 1]) * t
	}
	return output[output.length - 1]
}

export interface Instruction {
	op: Operation | 'input' | 'constant'
	args: number[]
	input?: number[]
	output?: number[]
}

/** 声明时将引用编成编号。运行时按需取值，未选中的分支不求值，共用的结果每帧只算一次。 */
export function expressions() {
	const inputs: MotionValue[] = []
	const values: number[] = []
	const ids = new Map<Operand, number>()
	const code: Instruction[] = []
	const local: Instruction[] = []
	function compile(value: Operand): number {
		const known = ids.get(value)
		if (known != null) return known
		const formula = typeof value === 'number' ? undefined : formulas.get(value)
		let instruction: Instruction
		if (formula) instruction = { ...formula, args: formula.args.map(compile) }
		else if (typeof value === 'number') instruction = { op: 'constant', args: [value] }
		else {
			instruction = { op: 'input', args: [inputs.length] }
			inputs.push(value as MotionValue)
		}
		const id = code.push(instruction) - 1
		ids.set(value, id)
		return id
	}

	return {
		inputs, values, code, ...interpreter(code, values),
		// 手势输入只在本次声明内有效，既不能反写，也不会泄露到下一组场景的快照里。
		signal() {
			const input = Object.freeze(new Expression())
			const op: Instruction = { op: 'input', args: [] }
			local.push(op)
			ids.set(input, code.push(op) - 1)
			return input
		},
		seal() {
			local.forEach((op, i) => {
				op.args = [inputs.length + i]
				values[inputs.length + i] = 0
			})
		},
		number: (value: MotionOperand) => compile(number(value)),
		step: (value: MotionExpression) => compile(numeric({ op: 'step', args: [number(value)] })),
		condition: (value: MotionCondition) => compile(condition(value))
	}
}

/** 已编译的声明可以在独立时间轴上预采样，不改变当前帧的求值缓存。 */
export function interpreter(code: Instruction[], values: number[]) {
	const results: number[] = []
	const stamps: number[] = []
	let frame = 0

	function read(id: number): number {
		if (stamps[id] !== frame) {
			results[id] = finite(evaluate(code[id]))
			stamps[id] = frame
		}
		return results[id]
	}

	function evaluate({ op, args, input, output }: Instruction): number {
		if (op === 'constant') return args[0]
		if (op === 'input') return values[args[0]]
		const a = read(args[0])
		if (op === 'abs') return Math.abs(a)
		if (op === 'step') return Math.round(a)
		if (op === 'map') return mapped(a, input!, output!)
		if (op === 'when') return read(a ? args[1] : args[2])
		if (op === 'and') return a && read(args[1])
		if (op === 'or') return a || read(args[1])
		const b = read(args[1])
		switch (op) {
			case 'clamp': return Math.max(b, Math.min(read(args[2]), a))
			case 'add': return a + b
			case 'sub': return a - b
			case 'mul': return a * b
			case 'div':
				if (b === 0) throw new RangeError('运动表达式除数不能为零')
				return a / b
			case 'hypot': return Math.hypot(a, b)
			case 'lt': return Number(a < b)
			case 'lte': return Number(a <= b)
			case 'gt': return Number(a > b)
			case 'gte': return Number(a >= b)
			case 'eq': return Number(a === b)
		}
	}

	return { read, begin() { frame++ } }
}
