import type { NumberPart } from './format'

// y 以行高为单位，0 在正中，±1 刚好离开裁切窗口。
type Layer = { char: string, y: number }
export type Column = { key: string, width: number, layers: Layer[] }

// 静止时每列只保留一个居中的字符。
export function restingColumns(parts: NumberPart[]): Column[] {
	return parts.map(({ key, char }) => ({ key, width: 1, layers: [{ char, y: 0 }] }))
}

/** 同一位的新旧字符一起移动。反向时直接拉回仍在窗口内的目标字符。 */
function moveColumn(key: string, before: Column | undefined, after: Column | undefined, direction: number) {
	const width = before?.width ?? 0
	const endWidth = after ? 1 : 0
	const layers = before ? before.layers.slice() : []
	const target = after?.layers[0].char
	const existing = layers.find(layer => layer.char === target)
	if (after && existing?.y === 0 && width === 1) return () => after
	let distance = existing?.y ?? 0
	if (!existing) {
		// 退场相当于滚到下一格空位，已有字符沿同一方向移出窗口。符号仅收放宽度。
		if (key.startsWith('i') || key.startsWith('f')) {
			const edge = layers.reduce((max, layer) => Math.max(max, layer.y * direction), -1)
			distance = (layers.length ? edge + 1 : 1) * direction
		}
		if (target != null) layers.push({ char: target, y: distance })
	}
	return (progress: number): Column => ({
		key, width: width + (endWidth - width) * progress,
		layers: layers.map(layer => ({ char: layer.char, y: layer.y - distance * progress }))
			.filter(layer => Math.abs(layer.y) < 1)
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

/** 只在目标变化时合并数位，保留正在退场的符号和高位。 */
export function planRoll(current: Column[], parts: NumberPart[], direction: number) {
	const target = restingColumns(parts)
	const start = new Map(current.map(column => [column.key, column]))
	const end = new Map(target.map(column => [column.key, column]))
	const keys = [...new Set([...start.keys(), ...end.keys()])].sort((a, b) => order(a) - order(b))
	const moves = keys.map(key => moveColumn(key, start.get(key), end.get(key), direction))
	return (progress: number) => {
		if (progress <= 0) return current
		if (progress >= 1) return target
		return moves.map(move => move(progress))
	}
}
