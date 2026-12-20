import type { Cell, Layout } from './layout'

export interface Pose {
	x: number
	y: number
	scale: number
	opacity: number
}
export interface Move {
	cell: Cell
	from: Pose
	to: Pose
}

/** 成员静止时的视觉属性。 */
function rest(cell: Cell): Pose {
	return { x: cell.x, y: cell.y, scale: 1, opacity: 1 }
}

/** 队尾从右侧进出，移除中间成员时原位淡出，避免穿过补位的邻居。 */
function hidden(cell: Cell, diameter: number, tail: boolean): Pose {
	const dx = cell.member && tail ? Math.min(24, diameter * .45) : 0
	return { x: cell.x + dx, y: cell.y, scale: dx ? .96 : .86, opacity: 0 }
}

/** 快速反向、增删时只在交接点计算一次当前位置。 */
export function sampleMoves(moves: Move[], t: number) {
	const current = new Map<string, Pose>()
	for (const { cell, from, to } of moves) {
		current.set(cell.id, {
			x: from.x + (to.x - from.x) * t,
			y: from.y + (to.y - from.y) * t,
			scale: from.scale + (to.scale - from.scale) * t,
			opacity: from.opacity + (to.opacity - from.opacity) * t
		})
	}
	return current
}

/** 数据增删、换序和网格切换时保留离场节点直到本轮结束。 */
export function planMoves(previous: Cell[], layout: Layout, offset: number, current?: Map<string, Pose>,
	offsets?: Map<string, Pose>, previousDiameter = layout.diameter) {
	const old = new Map<string, Cell>()
	const moves: Move[] = []
	for (const cell of previous) old.set(cell.id, cell)
	// 模板已经使用新直径。缩放绕中心发生，先还原旧中心，再还原这一帧的实际尺寸。
	const inset = (previousDiameter - layout.diameter) / 2
	const ratio = previousDiameter / layout.diameter
	function rebase(cell: Cell, pose: Pose): Pose {
		return { x: pose.x + inset - (cell.member ? offset : 0), y: pose.y + inset,
			scale: pose.scale * ratio, opacity: pose.opacity }
	}
	function start(cell: Cell) {
		const extra = offsets?.get(cell.id)
		const pose = extra ? { ...extra, x: cell.x + extra.x, y: cell.y + extra.y } : current?.get(cell.id) ?? rest(cell)
		return rebase(cell, pose)
	}
	let lastIndex = -1, lastOldIndex = -1
	for (const cell of layout.cells) {
		const prior = old.get(cell.id)
		if (cell.member && prior?.member) {
			lastIndex = cell.member.index
			lastOldIndex = Math.max(lastOldIndex, prior.member.index)
		}
	}
	for (const cell of layout.cells) {
		const prior = old.get(cell.id)
		const from = prior ? start(prior) : hidden(cell, layout.diameter, (cell.member?.index ?? -1) > lastIndex)
		moves.push({ cell, from, to: rest(cell) })
		old.delete(cell.id)
	}
	for (const cell of old.values()) {
		const exit = hidden(cell, previousDiameter, (cell.member?.index ?? -1) > lastOldIndex)
		moves.push({ cell, from: start(cell), to: rebase(cell, exit) })
	}
	return moves
}
