import { MIO_GAP_SM } from '@/utils/mio/tokens'
import { damp } from '@/utils/mio/damping'
import type { AvatarGroupItem, AvatarGroupMember } from '../types'

export interface Member extends AvatarGroupMember {
	id: string
	label: string
}

export interface Cell {
	id: string
	member: Member | null
	x: number
	y: number
	layer: number
	/** 退场成员不参与点击与键盘导航。 */
	leaving?: boolean
}

export interface Layout {
	cells: Cell[]
	total: number
	memberCount: number
	count: number
	/** 收起后的真实溢出人数，展开时保留给同一个按钮。 */
	overflow: number
	diameter: number
	width: number
	/** 成员滚动视口宽度。 */
	port: number
	track: number
	height: number
	pitch: number
	stretchLimit: number
	focus: boolean
	expandedFocus: boolean
	expanded: boolean
	grid: boolean
}

export interface LayoutOptions {
	width: number
	size: number
	gap: number
	limit?: number
	grid: boolean
	columns?: number
	leftTop: boolean
	expanded: boolean
	showCollapse: boolean
	/** 组内管理展开时，所有成员能叠放就恢复紧凑布局。 */
	collapseIfFits?: boolean
	autoSize?: boolean
	detail?: boolean
	focus: boolean
}

/** 只做一次身份校验，事件使用原始 key 和输入索引。 */
export function membersOf(items: AvatarGroupItem[], invalid?: (index: number) => void) {
	const result: Member[] = []
	const seen = new Set<string | number>()
	items.forEach((item, index) => {
		const key = item?.key
		if ((typeof key === 'string' ? !key.trim() : !Number.isFinite(key)) || seen.has(key)) {
			invalid?.(index)
			return
		}
		seen.add(key)
		const id = (typeof key === 'string' ? 's:' : 'n:') + key
		// 昵称由实际展示的头像读取，隐藏成员改名不必重新校验整份名单。
		result.push({ item, index, key, id, get label() { return item.label?.trim() || item.text?.trim() || '' } })
	})
	return result
}

/** 无效的数量限制回退到布局默认值。 */
function positiveInt(value: number | undefined, fallback: number) {
	return value != null && Number.isFinite(value) && value > 0 ? Math.max(1, Math.floor(value)) : fallback
}

const MIN_PITCH = 28
function minPitch(diameter: number) {
	return Math.max(diameter / 2, Math.min(MIN_PITCH, diameter))
}

const FOCUS_GROWTH = .34
const FOCUS_INSET = .45
const FOCUS_LIFT = FOCUS_INSET - FOCUS_GROWTH / 2
export const TIP_HEIGHT = 32
export const TIP_WIDTH = 112

/** 头像与浮层共用聚焦后的轮廓，展开时给右侧的收拢按钮留出空间。 */
export function focusBounds(layout: Layout) {
	const d = layout.diameter
	const button = layout.expanded && !layout.grid ? layout.cells[layout.memberCount] : null
	const width = Math.min(layout.port, button?.x ?? layout.port)
	const growth = Math.max(0, Math.min(FOCUS_GROWTH, width / d - 1))
	const pad = d * (1 + growth) / 2
	return { pad, right: Math.max(pad, width - pad), growth, y: -FOCUS_LIFT * d }
}

/** 选中头像沿原中心抬起，放大后会被裁切时才向内补偿。气泡使用同一轮廓。 */
export function selectedPose(layout: Layout, cell: Cell, scroll: number, bounds = focusBounds(layout)) {
	const center = cell.x + layout.diameter / 2 - scroll
	const x = Math.max(bounds.pad, Math.min(bounds.right, center)) - center
	return { x, y: bounds.y, scale: 1 + bounds.growth }
}

/** 包含收拢按钮在内，按整行宽度计算首屏能放下的完整头像数。 */
function fitStack(options: LayoutOptions, total: number, prefix: number) {
	const { size, gap, width: room } = options
	let diameter = size
	let spacing = gap >= 0 ? gap : MIO_GAP_SM
	if (options.autoSize) {
		const ratio = 1 + MIO_GAP_SM / size
		const natural = Math.round((room / size - 1) / ratio)
		const wanted = total - prefix <= 2 ? total : Math.min(total, Math.max(prefix + 1, natural))
		diameter = Math.min(size, Math.max(MIN_PITCH, Math.floor(room / (1 + wanted * ratio))))
		spacing = diameter * (ratio - 1)
	}
	spacing = Math.min(spacing, room / 3)
	diameter = Math.min(diameter, (room - spacing) / 2)
	const capacity = Math.floor((room - diameter) / (diameter + spacing))
	return { diameter, spacing, fit: Math.min(total, Math.max(1, capacity)) }
}

/** 收拢按钮的悬浮留白与越界跟随上限。 */
export function buttonTravel(diameter: number) {
	return Math.min(6, diameter * .11)
}

/** 静止位置是所有命中和动画的基准。计数项占一个完整位置。 */
export function layoutGroup(members: Member[], options: LayoutOptions): Layout {
	const { width, size, gap, grid } = options
	const total = members.length
	const result: Layout = {
		cells: [], total, memberCount: 0, count: 0, overflow: 0, diameter: size, width, port: width,
		track: width, height: 0,
		pitch: 0, stretchLimit: 0, focus: false, expandedFocus: false,
		expanded: options.expanded && (!options.collapseIfFits || total > 0), grid
	}
	if (!total || width <= 0) return result
	const box = Math.min(size, width)
	const preview = options.focus && !grid
	const minimum = gap < 0 ? minPitch(box) : box + gap
	const capacity = grid ? total : 1 + Math.floor((width - box) / minimum)
	const slots = Math.min(total, positiveInt(options.limit, total), capacity)
	const prefix = total > slots ? slots - 1 : slots
	if (options.collapseIfFits && prefix === total) result.expanded = false
	const expanded = result.expanded
	const visible = expanded ? total : prefix
	const toggle = options.showCollapse && prefix < total
	const pinned = toggle && !grid
	const { diameter: d, spacing, fit } = pinned ? fitStack(options, total, prefix) :
		{ diameter: box, spacing: gap >= 0 ? gap : MIO_GAP_SM, fit: total }
	const scroll = pinned && expanded && fit < total
	const spread = grid || expanded
	// 负间距只用于堆叠，长队展开时把可用宽度均分到各个中心距。
	const spaced = scroll && gap < 0 ? (width - d) / fit : d + spacing
	result.diameter = d
	result.memberCount = visible
	result.count = total - visible
	result.overflow = total - prefix
	result.focus = preview && !expanded && visible > 0
	result.expandedFocus = preview && expanded && visible > 0 && !options.detail
	const length = visible + (result.count > 0 || (expanded && toggle) ? 1 : 0)
	const columns = grid ? Math.min(positiveInt(options.columns, 4), 1 + Math.floor((width - d) / spaced)) : length
	const compact = pinned && options.autoSize ? Math.max(minPitch(d), .75 * d) : gap >= 0 ? spaced : Math.max(minimum, d + gap)
	const pitch = spread ? spaced : length < 2 ? 0 : Math.min(compact, (width - d) / (length - 1))
	// 行内只为头像上移和放大留位，昵称和操作面板都在视口浮层显示。
	const top = (preview || options.detail) && (prefix > 0 || pinned || expanded) ? Math.ceil(d * FOCUS_INSET) : 0
	// 收拢按钮在整段横滚中共用同一位置。显式间距给末位留足空间，均分布局保持整格滚动。
	const spare = Math.max(0, width - d - fit * (d + spacing))
	const buttonX = width - d - (scroll ? Math.min(buttonTravel(d), spare) : 0)
	const travel = gap < 0 ? (total - fit) * pitch : total * pitch - buttonX
	if (scroll) result.port = buttonX + d / 2
	result.track = scroll ? result.port + travel : grid ? width : Math.max(width, (length - 1) * pitch + d)
	result.pitch = pitch
	result.height = top + d + Math.floor((length - 1) / columns) * spaced
	for (let i = 0; i < length; i++) {
		const member = i < visible ? members[i] : null
		const col = i % columns
		const rowLength = Math.min(columns, length - i + col)
		const x = scroll ? (member ? col * pitch : buttonX) :
			(result.track - d - (rowLength - 1) * pitch) / 2 + col * pitch
		const y = top + Math.floor(i / columns) * spaced
		const layer = member == null ? length + 1 : options.leftTop ? length - i : i + 1
		result.cells.push({ id: member?.id ?? 'more', member, x, y, layer })
	}
	if (result.focus && visible > 1) {
		// 排满时也能向外拉动半个放大量，静止时不为回弹占位。
		const growth = d * FOCUS_GROWTH / 2
		const room = Math.max(growth, result.cells[0].x - growth)
		result.stretchLimit = Math.min(30, (visible - 1) * pitch * .1, room)
	}
	return result
}

/** 只比较可见位置。隐藏人数变化会更新计数，但不打断正在滑看的成员。 */
export function sameLayout(a: Layout, b: Layout) {
	return a.memberCount === b.memberCount && a.cells.length === b.cells.length &&
		a.width === b.width && a.height === b.height && a.diameter === b.diameter && a.pitch === b.pitch &&
		a.port === b.port && a.track === b.track && a.grid === b.grid && a.expanded === b.expanded &&
		a.focus === b.focus && a.expandedFocus === b.expandedFocus && a.cells.every((cell, i) => {
			const other = b.cells[i]
			return cell.id === other.id && cell.layer === other.layer && cell.x === other.x && cell.y === other.y
		})
}

/** 拖动时连续取值，点按只接受静止头像覆盖的范围。 */
export function focusAt(layout: Layout, x: number) {
	const first = layout.cells[0]
	const last = layout.memberCount - 1
	if (!first || last <= 0 || !layout.pitch) return 0
	return Math.max(0, Math.min(last, (x - first.x - layout.diameter / 2) / layout.pitch))
}

/** 只计算越过首尾中心的新增行程。在头像外半侧按下时，从按下点开始算。 */
export function focusStretch(layout: Layout, start: number, delta: number) {
	if (!layout.stretchLimit || !delta) return 0
	const edge = layout.cells[delta < 0 ? 0 : layout.memberCount - 1].x + layout.diameter / 2
	const travel = Math.max(0, delta < 0 ? start - edge : edge - start)
	const over = Math.abs(delta) - travel
	return over > 0 ? damp(Math.sign(delta) * over, .55, layout.stretchLimit) : 0
}

/** 外层事件按静止轮廓和堆叠层级兜底。展开后的按钮独立于滚动坐标。 */
export function hitCell(layout: Layout, x: number, y: number) {
	if (!Number.isFinite(x) || !Number.isFinite(y)) return null
	const d = layout.diameter
	let hit: Cell | null = null
	for (const cell of layout.cells) {
		if (!cell.member && layout.expanded) continue
		if (x < cell.x || x > cell.x + d || y < cell.y || y > cell.y + d) continue
		if (!hit || cell.layer > hit.layer) hit = cell
	}
	return hit
}
