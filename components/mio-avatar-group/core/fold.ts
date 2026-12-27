import type { Cell, Layout } from './layout'
import type { Pose } from './reflow'

/** 一帧内所有成员共享的几何进度、横滚偏移和按钮反馈。 */
interface Frame {
	spread: number
	offset: number
	/** 长队中略过的离屏成员数，折返时沿用同一批成员。 */
	skipped: number
	/** 超出首尾的视觉位移，独立于真实滚动量。 */
	pull: number
	arrow: number
	bump: number
	pulse: number
	/** 刚点按过成员时，先沿着收展轨迹把放大和抬升平滑消掉。 */
	focus: number
}

export interface Fold {
	closed: Layout
	opened: Layout
	rows: Cell[]
	/** 第一位成员到按钮的中心距，以展开后的间距为单位，可以包含半露的成员。 */
	span: number
	start: Frame
	opening: boolean
	duration: number
	offsets?: Map<string, Pose>
}

/** 夹住进度，避免浮点误差越过终态。 */
function unit(t: number) {
	return Math.min(1, Math.max(0, t))
}

/** 两端速度归零，供收拢和图标过渡使用。 */
function smooth(t: number) {
	const x = unit(t)
	return x * x * (3 - 2 * x)
}

/** 箭头有时只让出几像素。末段逐渐缩短淡入距离，让半露的成员也能接上静止帧。 */
function reveal(distance: number, spread: number) {
	if (distance <= 1e-6) return 0
	const fade = Math.min(.2, 1 - spread)
	return distance >= fade ? 1 : distance / fade
}

/** 仅同一组成员的单行收展使用此轨迹。手势中断时复用屏幕上的一帧。 */
export function planFold(previous: Layout, next: Layout, scroll: number, current?: Frame, pull = 0): Fold | null {
	if (previous.grid || next.grid || previous.expanded === next.expanded || previous.total !== next.total) return null
	const opening = next.expanded
	const closed = opening ? previous : next
	const opened = opening ? next : previous
	const button = next.cells[next.memberCount]
	if (!button || !closed.count || !opened.cells[opened.memberCount] ||
		closed.cells.some((cell, i) => cell.member && cell.id !== opened.cells[i].id)) return null
	const span = (opened.cells[opened.memberCount].x - opened.cells[0].x) / opened.pitch
	const page = Math.ceil(span - 1e-6)
	const front = Math.max(closed.memberCount, page)
	// 保留队首、当前可见成员和中间两屏。按整格扣除行程，使首帧和原生横滚位置一致。
	const skipped = current?.skipped ?? Math.max(0, Math.floor(scroll / opened.pitch) - front - 2 * page)
	const initial = opening ? 0 : 1
	const start = current ?? { spread: initial, offset: scroll - skipped * opened.pitch, skipped, pull,
		arrow: initial, bump: 0, pulse: 0, focus: 1 }
	const distance = Math.sqrt(Math.abs(1 - initial - start.spread))
	const duration = Math.max(90, opening ? 380 * distance : 270 * distance + Math.min(90, 16 * start.offset / opened.pitch))
	// 折返时取当前帧和目标帧的并集，保留按钮旁已经露出的半格。
	const edge = closed.memberCount + (span - closed.memberCount) * start.spread + start.offset / opened.pitch
	const end = Math.min(opened.total - skipped, Math.max(front, Math.ceil(edge - 1e-6)))
	const rows = opened.cells.slice(0, end).map((cell, i) => {
		if (skipped && i >= front) return { ...opened.cells[i + skipped], x: cell.x }
		return i < next.memberCount ? next.cells[i] : cell
	})
	rows.push(button)
	return { closed, opened, rows, span, opening, start, duration }
}

/** 同一时钟驱动间距和露出量，回弹只叠加在按钮上。 */
export function foldFrame(plan: Fold, t: number): Frame {
	const { start, opening, opened, closed } = plan
	const ease = opening ? 1 - (1 - t) ** 4 * (1 + 4 * t) : smooth(t)
	const target = opening ? 1 : 0
	const spread = start.spread + (target - start.spread) * ease
	const offset = start.offset * (1 - ease)
	const arrow = start.arrow + (target - start.arrow) * smooth((t - .48) / .36)
	const travel = Math.min(4, opened.diameter * .1)
	const bounce = opening ? travel * Math.sqrt(1 - start.spread) * (t / .8) ** 8 * ((1 - t) / .2) ** 2 : 0
	const remaining = (plan.span - closed.memberCount) * spread + offset / opened.pitch
	const pulse = opening ? 0 : Math.sin(Math.PI * remaining) ** 2 * Math.min(1, 2 / Math.max(1, remaining))
	return { spread, offset, skipped: start.skipped, pull: start.pull * (1 - ease), arrow, bump: start.bump * (1 - ease) + bounce,
		pulse: start.pulse + (pulse - start.pulse) * smooth(t / .16), focus: start.focus * (1 - smooth(t / .55)) }
}

/** 前排差值在两端为零，新增成员随按钮经过自己的位置依次显露。 */
export function foldPose(plan: Fold, frame: Frame, index: number): Pose {
	const pose = basePose(plan, frame, index)
	const extra = plan.offsets?.get(plan.rows[index].id)
	if (!extra || !frame.focus) return pose
	pose.x += extra.x * frame.focus
	pose.y += extra.y * frame.focus
	pose.scale += (extra.scale - 1) * frame.focus
	pose.opacity *= 1 + (extra.opacity - 1) * frame.focus
	return pose
}

function basePose(plan: Fold, frame: Frame, index: number): Pose {
	const { closed, opened, rows } = plan
	const { spread, offset, pull, bump, pulse, arrow } = frame
	const count = closed.memberCount
	const from = closed.cells[count]
	const to = opened.cells[opened.memberCount]
	const button = from.x + (to.x - from.x) * spread
	const y = from.y + (to.y - from.y) * spread
	if (!rows[index].member) {
		const follow = opened.window === opened.total ? pull : Math.max(0, pull)
		return { x: button + bump - follow, y, scale: 1 + pulse * .032, opacity: 1 }
	}
	const pitch = opened.pitch
	if (index < count) {
		const first = closed.cells[index].x
		const delta = opened.cells[index].x - first
		const skew = index * (count - index) * (pitch - closed.pitch) * .085
		const limit = Math.abs(delta) * .8
		const stagger = Math.max(-limit, Math.min(limit, skew)) * spread * (1 - spread)
		const x = first + delta * spread - stagger - offset
		return { x: Math.min(button, x) - pull, y, scale: 1, opacity: reveal((button - x) / pitch, spread) }
	}
	const passed = (plan.span - count) * spread + offset / pitch - (index - count)
	const scale = 1 - .13 * (1 - arrow) * (1 - smooth(passed / .8))
	return { x: button - Math.max(0, passed) * pitch - pull, y, scale, opacity: reveal(passed, spread) }
}
