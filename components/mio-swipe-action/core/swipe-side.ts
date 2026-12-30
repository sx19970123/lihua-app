import { MIO_GAP_SM, MIO_HIT_SIZE, MIO_TEXT_BASE } from '@/utils/mio/tokens'
import type { SwipeAction } from '../types'

export const SIDE_L = 0
export const SIDE_R = 1
export type Side = typeof SIDE_L | typeof SIDE_R
export const FULL_DISTANCE = 64
export const FULL_RELEASE = 55
const GAP = MIO_GAP_SM
const ICON_WIDTH = 40
const LABEL_MIN = 60
const LABEL_PADDING = 30
const REVEAL_TAIL = 16
const REVEAL_RISE = 10
const REVEAL_SCALE = 0.6

/** 操作身份只随数据变化，行宽变化不会替换确认或加载中的按钮。 */
export interface SwipeButton {
	action: SwipeAction
	side: Side
	id: string
	slot: number
	icon: boolean
	disabled: boolean
	fullSwipe?: SwipeAction['fullSwipe']
	confirm: boolean
	confirmText: string
	data: unknown
}

export interface SwipeSide {
	items: SwipeButton[]
	/** 触区包含两侧各半个按钮间距，外缘留出另一半。 */
	widths: number[]
	total: number
}

/** 保留短文案的固定内距，长文案在可用宽度内截断。 */
function labelWidth(text: string) {
	let units = 0
	for (const char of text) units += char.charCodeAt(0) > 255 ? 1 : 0.56
	return Math.max(LABEL_MIN, Math.ceil(units * MIO_TEXT_BASE) + LABEL_PADDING)
}

/** 左右两侧均从行外缘向内容排列，保留数组中从左到右的显示顺序。 */
export function swipeLayout(actions: SwipeAction[], prefix: string) {
	const buttons: SwipeButton[] = []
	const sides: SwipeSide[] = []
	/** 按外缘到内侧记录自然宽度，空侧不占间距。 */
	function group(side: Side, list: SwipeAction[]) {
		const widths = list.map(action => action.icon ? ICON_WIDTH + GAP : labelWidth(action.text) + GAP)
		const items = list.map(action => {
			const item: SwipeButton = {
				action, side, id: prefix + side + '-' + encodeURIComponent(action.event),
				slot: buttons.length, icon: !!action.icon,
				disabled: action.disabled === true, fullSwipe: action.fullSwipe,
				confirm: action.confirm === true, confirmText: action.confirmText ?? '确认操作？', data: action.data
			}
			buttons.push(item)
			return item
		})
		sides[side] = { items, widths, total: widths.reduce((sum, size) => sum + size, list.length ? GAP : 0) }
	}
	group(SIDE_L, actions.filter(action => action.side === 'left'))
	group(SIDE_R, actions.filter(action => (action.side ?? 'right') === 'right').reverse())
	return { buttons, sides }
}

/** 优先收紧长文案，能容纳时保留图标原宽和一列可点按的正文。 */
export function fitSwipeSide(group: SwipeSide, width: number): SwipeSide {
	if (!group.total || group.total <= width - MIO_HIT_SIZE) return group
	const { items } = group
	const minimum = items.reduce((sum, item) => sum + (item.icon ? ICON_WIDTH + GAP : MIO_HIT_SIZE), GAP)
	const available = Math.min(width, Math.max(minimum, width - MIO_HIT_SIZE))
	if (group.total <= available) return group
	// 连最小触区都放不下时均分剩余空间，避免内侧按钮被整列裁掉。
	const ratio = available > minimum ? (available - minimum) / (group.total - minimum) : 0
	const widths = group.widths.map((size, i) => {
		if (available < minimum) return Math.max(0, available - GAP) / items.length
		return items[i].icon ? size : Math.floor(MIO_HIT_SIZE + (size - MIO_HIT_SIZE) * ratio)
	})
	return { items, widths, total: Math.min(width, widths.reduce((sum, size) => sum + size, GAP)) }
}

/** 长确认文案截断，给点正文撤回确认留出一列触区。 */
export function confirmationWidth(item: SwipeButton, total: number, width: number) {
	const available = Math.max(MIO_HIT_SIZE + GAP, width - MIO_HIT_SIZE)
	return Math.min(width, available, Math.max(total, labelWidth(item.confirmText) + GAP * 2))
}

/** 同侧最外的禁用项不会把全滑交给相邻操作。 */
export function fullButton(group: SwipeSide) {
	const item = group.items[0]
	return item && !item.disabled && (item.fullSwipe === 'execute' || item.fullSwipe === 'confirm') ? item : null
}

/** 一次采样同步更新触区和外观，图标与文字仅在揭示阶段跟随缩放。 */
export function placeButtons(group: SwipeSide, amount: number, confirm: SwipeButton | null, confirmWidth: number, phase: number,
	essential: boolean, place: (item: SwipeButton, width: number, transform: string, opacity: number) => void) {
	const extra = Math.max(0, amount - group.total)
	let edge = GAP / 2
	for (let i = 0; i < group.items.length; i++) {
		const item = group.items[i]
		const size = group.widths[i]
		const selected = item === confirm
		// 按钮露出后仍有一段浮起行程，最后一个按钮随整行展开一起落位。
		const start = (edge - GAP / 2) * 0.875
		const end = Math.min(group.total, edge + size + REVEAL_TAIL)
		const progress = essential ? 1 : Math.min(1, Math.max(0, (amount - start) / (end - start)))
		const reveal = selected ? Math.max(phase, progress) : progress
		// 先显色，缩放和上移在中段加速。确认时其余按钮独立淡出。
		const remaining = 1 - reveal * reveal * (3 - 2 * reveal)
		const fade = selected ? 1 : Math.max(0, 1 - phase * 1.6)
		const opacity = (1 - (1 - reveal) ** 2) * fade
		const scale = essential ? 1 : (1 - (1 - REVEAL_SCALE) * remaining) * (0.74 + 0.26 * fade)
		const y = remaining * REVEAL_RISE
		let x = edge + (i > 0 ? extra : 0)
		let width = size + (i === 0 ? extra : 0)
		edge += size
		if (selected) {
			x += (GAP / 2 - x) * phase
			width += (Math.max(0, Math.max(confirmWidth, amount) - GAP) - width) * phase
		}
		const offset = item.side === SIDE_L ? x : -x
		const move = 'translateX(' + offset + 'px)'
		place(item, width, scale === 1 ? move : move + ' translateY(' + y + 'px) scale(' + scale + ')', opacity)
	}
}
