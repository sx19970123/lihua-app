import type { MioCountToProps } from '../types'
import type { NumberPart } from './format'
import { arrive, depart, READABLE, ROLL_END, rollingDigit, samplePath, stagger, type Layer, type Path } from './trajectory'

export type Column = { key: string, width: number, layers: Layer[] }
export type RollPlan = ReturnType<typeof planRoll>
type RollOptions = { direction?: MioCountToProps['direction'], previous?: Column[] }

/** 只复用上一目标中未变的静止列，保留停稳前后的样式缓存。 */
export function restingColumns(parts: NumberPart[], previous?: Column[]): Column[] {
	return parts.map(({ key, char }, index) => {
		const prior = previous?.[index]
		return prior?.key === key && prior.layers[0].char === char
			? prior : { key, width: 1, layers: [{ char, y: 0 }] }
	})
}

// 相对小数点排序。例如千位 i3、千位符 s3、百位 i2 对应 -4、-3.5、-3。
function order(key: string) {
	if (key === 'sign') return -Infinity
	if (key === 'point') return 0
	const place = Number(key.slice(1))
	if (key.startsWith('f')) return place
	return -place - (key.startsWith('s') ? 0.5 : 1)
}

/** 同一列最多保留一个离场字。反向时优先拉回仍然可见的目标字。 */
function movingLayers(before: Column | undefined, char: string | undefined, dir: number) {
	const layers = before?.layers ?? []
	const paths: Path[] = []
	const existing = layers.find(layer => layer.char === char)
	let old: Layer | undefined
	for (const layer of layers) {
		if (layer !== existing && (!old || (layer.opacity ?? 1) > (old.opacity ?? 1))) old = layer
	}
	if (old) paths.push({ char: old.char, frames: depart(old, dir) })
	if (char != null) {
		const incoming = { char, frames: arrive(existing, dir) }
		if (existing && existing === layers[0]) paths.unshift(incoming)
		else paths.push(incoming)
	}
	return paths
}

type Move = {
	index: number
	initial: number
	delta: number
	span: number
	layers: (time: number, prepare: boolean) => Layer[]
}

/** 普通滚动预挂载时保留透明的入场字，其余时刻只生成可见层。 */
function pathLayers(paths: Path[], time: number, prepare: boolean) {
	const layers: Layer[] = []
	for (const path of paths) {
		const layer = samplePath(path, time)
		if (prepare) layer.prepareDeep = true
		if (prepare || layer.opacity! > 0) layers.push(layer)
	}
	return layers
}

/** 只在目标变化时对齐数位。等宽时直接配对，增减位数时才按小数点重新排序。 */
export function planRoll(current: Column[], target: Column[], change: number, { direction, previous }: RollOptions = {}) {
	const dir = direction === 'up' || (direction !== 'down' && change > 0) ? 1 : -1
	const rapid = previous != null
	const resize = current.length !== target.length || current.some((c, i) => c.key !== target[i].key || c.width !== 1)
	const tracks: { key: string, path: Path }[] = []
	const rolling: ((rank: number, count: number) => void)[] = []
	const base: Column[] = []
	const moves: Move[] = []
	let pending: Map<string, Column> | undefined

	/** 静止数位直接复用。只有发生变化的列需要逐帧取样。 */
	function add(before: Column | undefined, after: Column | undefined) {
		const initial = before?.width ?? 0, delta = (after ? 1 : 0) - initial
		const char = after?.layers[0].char
		if (!delta && before && after && before.layers.length === 1 && before.layers[0].char === char) {
			// 进位后的下一档只动低位，已经到位的高位清除残余位移。
			base.push(before.layers[0].opacity == null ? before : after)
			return
		}
		const column = (after ?? before)!
		const { key } = column
		const index = base.push(column) - 1
		let prior = previous?.[index]
		if (previous && prior?.key !== key) {
			pending ??= new Map(previous.map(c => [c.key, c]))
			prior = pending.get(key)
		}
		// 展开和收回的剩余宽度按时间平方衰减。同向续播只走剩余行程。
		let span = rapid ? READABLE : .62
		if (delta && rapid && (prior != null) === (after != null)) span *= Math.sqrt(Math.abs(delta))

		let layers: Move['layers']
		if (!key.startsWith('i') && !key.startsWith('f')) {
			layers = () => column.layers
		} else if (rapid) {
			const visible = before?.layers ?? []
			const old = visible.length === 2 && visible[1].opacity! > visible[0].opacity! ? visible[1] : visible[0]
			const last = prior?.layers[0].char
			const digit = rollingDigit(old, char, dir, last)
			// 间隔短于错峰时，延续中的高位不能在每次改个位时重新等待。
			if (last !== char) rolling.push(digit.offset)
			layers = digit.sample
		} else {
			const paths = movingLayers(before, char, dir)
			rolling.push((rank, count) => stagger(paths, rank, count))
			for (const path of paths) tracks.push({ key, path })
			layers = (time, prepare) => pathLayers(paths, time, prepare)
		}
		moves.push({ index, initial, delta, span, layers })
	}

	if (resize) {
		const start = new Map(current.map(c => [c.key, c]))
		const end = new Map(target.map(c => [c.key, c]))
		const keys = [...new Set([...start.keys(), ...end.keys()])].sort((a, b) => order(a) - order(b))
		for (const key of keys) add(start.get(key), end.get(key))
	} else {
		for (let i = 0; i < current.length; i++) add(current[i], target[i])
	}
	// 递增从低位起，递减从高位起。固定上下方向只影响位移，不改变进退位的顺序。
	if (change > 0) rolling.reverse()
	rolling.forEach((offset, rank) => offset(rank, rolling.length))

	/** 同一帧按当前占位和字形一起排版。 */
	function sample(time: number, prepare = false): Column[] {
		if (time <= 0 && !prepare) return current
		if (!moves.length || time >= (rapid ? ROLL_END : 1)) return target
		const result = base.slice()
		for (const { index, initial, delta, span, layers } of moves) {
			const width = delta ? initial + delta * (1 - (1 - Math.min(1, time / span)) ** 2) : initial
			result[index] = { key: base[index].key, width, layers: layers(time, prepare) }
		}
		return resize ? result.filter(column => column.width > 0) : result
	}

	// 首帧前撤回目标时，当前姿态已经是静止的目标。
	const atRest = !moves.length && base.every((column, i) => column === current[i])
	return { tracks, resize, rapid, atRest, sample }
}
