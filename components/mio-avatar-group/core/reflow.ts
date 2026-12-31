import type { Cell, Layout } from './layout'
import type { Track } from './fold'
import { buttonInset } from './scroll'

// 大网格整批更新时直接交付新布局，避免同时给数百个节点创建 Motion 绑定。
const MAX_CHANGES = 48
export const HIDDEN_SCALE = .78
type ChangeTrack = Track & { scale: number, dy: number }

export interface Change {
	tracks: Map<string, ChangeTrack>
	leaving: Cell[]
	height: number
	counter?: { count: number, total: number, expanded: boolean }
}

/** 横滚只取视口和两侧各一格，离屏的成员不创建动画。 */
function windowCells(layout: Layout, left: number) {
	if (layout.grid || layout.track <= layout.port + .5) return layout.cells
	const first = Math.max(0, Math.floor(left / layout.pitch) - 1)
	const end = Math.min(layout.memberCount, Math.ceil((left + layout.port) / layout.pitch) + 1)
	const cells = layout.cells.slice(first, end)
	const button = layout.cells[layout.memberCount]
	if (button) cells.push(button)
	return cells
}

/** 只接续同一成员的在途位置。离场节点仅从上一份真实名单取，不累积更早的残影。 */
export function planChange(previous: Layout, next: Layout, left: number, target: number, active: Change | null, progress: number) {
	if (previous.total === next.total || previous.grid !== next.grid || previous.width !== next.width || !next.width ||
		(previous.expanded !== next.expanded && (next.expanded || next.overflow))) return null
	const old = new Map(windowCells(previous, left).map(cell => [cell.id, cell]))
	const visible = windowCells(next, target)
	const tracks = new Map<string, ChangeTrack>()
	const plan: Change = { tracks, leaving: [], height: Math.max(previous.height, next.height) }
	const remaining = 1 - progress
	// 出现或移除计数项时，自适应头像的直径也可能改变。缩放围绕圆心，所以先对齐圆心。
	const inset = (previous.diameter - next.diameter) / 2
	const ratio = previous.diameter / next.diameter
	const buttonDelta = buttonInset(next, target) - buttonInset(previous, left)
	const delta = (cell: Cell) => cell.member ? target - left : buttonDelta
	function move(cell: Cell, source?: Cell) {
		const prior = active?.tracks.get(cell.id)
		const from = prior?.cell ?? source
		const opacity = prior ? prior.endOpacity + (prior.opacity - prior.endOpacity) * Math.max(0, remaining) : Number(!!source)
		const endScale = prior?.endOpacity ? 1 : HIDDEN_SCALE
		const scale = prior ? (endScale + (prior.scale - endScale) * remaining) * ratio : source ? ratio : HIDDEN_SCALE
		const dx = from ? from.x + inset + delta(cell) - cell.x + (prior?.dx ?? 0) * remaining : 0
		const dy = from ? from.y + inset - cell.y + (prior?.dy ?? 0) * remaining : 0
		const endOpacity = cell.leaving ? 0 : 1
		if (dx || dy || opacity !== endOpacity || scale !== (endOpacity ? 1 : HIDDEN_SCALE)) {
			tracks.set(cell.id, { cell, dx, dy, scale, opacity, endOpacity })
		}
	}
	for (const cell of visible) {
		move(cell, old.get(cell.id))
		if (tracks.size > MAX_CHANGES) return null
		old.delete(cell.id)
	}
	for (const cell of old.values()) {
		// 滑出绑定窗口的成员仍由原生滚动区持有，不能为同一 key 再建节点。
		if (visible !== next.cells && next.cells.some(other => other.id === cell.id)) continue
		const exit = { ...cell, x: cell.x + delta(cell), leaving: true }
		move(exit, cell)
		if (!tracks.has(cell.id)) continue
		if (tracks.size > MAX_CHANGES) return null
		plan.leaving.push(exit)
		if (!cell.member) plan.counter = { count: previous.overflow, total: previous.total, expanded: previous.expanded }
	}
	return tracks.size ? plan : null
}
