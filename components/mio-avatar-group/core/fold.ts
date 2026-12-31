import type { Cell, Layout } from './layout'
import { buttonInset } from './scroll'

/** 按终点排版。位移只由 Motion 写入，透明度始终限制在可见范围内。 */
export interface Track {
	cell: Cell
	dx: number
	dy?: number
	scale?: number
	opacity: number
	endOpacity: number
}

export interface Fold {
	tracks: (Track & { index: number })[]
	arrow: number
	target: number
}

/** 按钮用视口坐标，成员用减去原生滚动量后的坐标。 */
function position(layout: Layout, index: number, offset: number) {
	const button = layout.cells[layout.memberCount]
	if (index < 0) return { x: button.x - buttonInset(layout, offset), opacity: 1 }
	const cell = layout.cells[index]
	if (!cell?.member || cell.x - offset >= button.x) return { x: button.x, opacity: 0 }
	const x = Math.max(-layout.diameter, cell.x - offset)
	return { x, opacity: x > -layout.diameter ? 1 : 0 }
}

/** 只取堆叠成员、首屏和当前视口的并集，长队无需穿过中间的离屏成员。 */
function visibleIndices(closed: Layout, opened: Layout, offset: number) {
	const edge = opened.cells[opened.memberCount].x
	const count = opened.memberCount
	const end = (left: number) => Math.min(count, Math.ceil((left + edge - opened.cells[0].x) / opened.pitch - 1e-6))
	const front = Math.max(closed.memberCount, end(0))
	const indices = Array.from({ length: front }, (_, i) => i)
	const last = end(offset)
	for (let i = Math.max(front, Math.floor(offset / opened.pitch)); i < last; i++) indices.push(i)
	indices.push(-1)
	return indices
}

/** 仅在同一份名单的单行开合之间折返。数据与布局变化直接落位。 */
export function planFold(previous: Layout, next: Layout, offset: number, active?: Fold | null, progress = 0): Fold | null {
	if (previous.expanded === next.expanded || previous.grid || next.grid || previous.total !== next.total ||
		previous.width !== next.width || previous.height !== next.height || previous.diameter !== next.diameter ||
		previous.overflow !== next.overflow) return null
	const opened = next.expanded ? next : previous
	const closed = next.expanded ? previous : next
	if (!closed.count || !opened.cells[opened.memberCount] || !closed.cells[closed.memberCount]) return null

	const indices = active?.tracks.map(track => track.index) ?? visibleIndices(closed, opened, offset)
	// 滑到前排完全离屏时，让当前一屏和紧凑组逐格交接，避免整组从左侧同一点钻出。
	const swap = !active && previous.expanded && closed.memberCount > 0 &&
		opened.cells[closed.memberCount - 1].x + opened.diameter <= offset
	const remaining = 1 - progress
	const fade = Math.max(0, Math.min(1, remaining))
	const tracks = indices.map((index, i) => {
		const prior = active?.tracks[i]
		const from = prior ? {
			x: prior.cell.x + prior.dx * remaining,
			opacity: prior.endOpacity + (prior.opacity - prior.endOpacity) * fade
		} : position(previous, index, offset)
		const to = position(next, index, 0)
		if (swap && index >= 0) {
			if (to.opacity) from.x = position(opened, index, 0).x
			else if (from.opacity) {
				const slot = Math.max(0, Math.round(from.x / opened.pitch))
				to.x = closed.cells[Math.min(slot, closed.memberCount)].x
			}
		}
		const cell = index < 0 ? { ...next.cells[next.memberCount], x: to.x } :
			{ ...opened.cells[index], x: to.x, leaving: !to.opacity }
		return { index, cell, dx: from.x - to.x, opacity: from.opacity, endOpacity: to.opacity }
	})
	const arrow = active ? active.target + (active.arrow - active.target) * fade : Number(previous.expanded)
	return { tracks, arrow, target: Number(next.expanded) }
}
