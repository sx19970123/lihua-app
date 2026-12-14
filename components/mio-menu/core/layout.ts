import { MIO_GAP_MD, MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import type { ElementBox } from '@/utils/mio/components/measure'
import type { MioMenuEntry, MioMenuOption, MioMenuOptions, MioMenuShortcut } from '../types'

type MenuCell = { index: number, option: MioMenuOption, branch: boolean, top: number }
export type MenuRow = { key: string, horizontal: boolean, height: number, divider: boolean, cells: MenuCell[] }
export type MenuLayout = { rows: MenuRow[], cells: MenuCell[], height: number, shape: string, branches: boolean, loading: number }

// 图文快捷项为两行内容留出空间，纯图标保持普通列表行高度。
const CAPTION_SIZE = MIO_ROW_HEIGHT + MIO_GAP_MD
const ICON_WIDTH = 44

/** 按钮和分支共用是否可展开的判断。忽略空组，加载行和禁用项仍然需要展示。 */
export function hasMenuEntries(options?: MioMenuOptions) {
	return options?.some(item => !('options' in item) || item.options.length > 0) === true
}

/** 纯图标项补齐选中事件的文案字段，不改调用方对象。 */
function shortcut(item: MioMenuShortcut): MioMenuOption {
	return item.label == null ? { ...item, label: '' } : item as MioMenuOption
}

/** 加载行沿用禁用项的命中规则，不继承原选项的分支和勾选。 */
function vertical(item: MioMenuEntry): MioMenuOption {
	if (item.loading !== true) return item
	return { key: item.key, loading: true, label: item.label ?? '', disabled: true, divider: item.divider }
}

/** 非空横排组先按可用宽度确定行数，再均分每行列数，测高和渲染沿用同一规则。 */
function shortcutGrid(items: MioMenuShortcut[], width: number) {
	const caption = items.some(item => !!item.label)
	const capacity = width > 0 ? Math.max(1, Math.floor(width / (caption ? CAPTION_SIZE : ICON_WIDTH))) : items.length
	const rows = Math.ceil(items.length / capacity)
	return { rows, columns: Math.ceil(items.length / rows), rowHeight: caption ? CAPTION_SIZE : MIO_ROW_HEIGHT }
}

/** 子面板定位只统计本层高度，行列对象留到菜单渲染时创建。 */
export function menuHeight(options: MioMenuOptions, width: number): number {
	let height = 0
	for (const entry of options) {
		if (!('options' in entry)) {
			height += MIO_ROW_HEIGHT
		} else if (entry.direction !== 'horizontal') {
			height += entry.options.length * MIO_ROW_HEIGHT
		} else if (entry.options.length) {
			const grid = shortcutGrid(entry.options, width)
			height += grid.rows * grid.rowHeight
		}
	}
	return height
}

/** 一次生成展示、滑选和分支定位共用的行列。只遍历当前层，不展开子树。 */
export function layoutMenu(options: MioMenuOptions, width: number): MenuLayout {
	const rows: MenuRow[] = []
	const cells: MenuCell[] = []
	let height = 0
	let branches = false
	let loading = 0
	let afterGroup = false
	let shape = ''

	/** 每行内各单元等宽，顶部偏移相对于菜单内容起点。 */
	function append(items: MioMenuOption[], horizontal: boolean, size: number) {
		const first = items[0]
		const row = items.map(option => {
			if (option.loading) loading++
			const branch = !horizontal && hasMenuEntries(option.children)
			const cell = { index: cells.length, option, branch, top: height }
			if (branch) branches = true
			cells.push(cell)
			return cell
		})
		const key = typeof first.key + ':' + first.key
		rows.push({ key, horizontal, height: size, divider: !horizontal && !!first.divider, cells: row })
		height += size
		if (horizontal) shape += ':' + row[0].index + '/' + row.length + '/' + size
	}

	for (const entry of options) {
		const group = 'options' in entry
		if (group && !entry.options.length) continue
		if ((group || afterGroup) && rows.length) rows[rows.length - 1].divider = true
		afterGroup = group
		if (!group) {
			append([vertical(entry)], false, MIO_ROW_HEIGHT)
		} else if (entry.direction === 'horizontal') {
			const items = entry.options
			const { columns, rowHeight } = shortcutGrid(items, width)
			for (let i = 0; i < items.length; i += columns) {
				append(items.slice(i, i + columns).map(shortcut), true, rowHeight)
			}
		} else {
			for (const item of entry.options) append([vertical(item)], false, MIO_ROW_HEIGHT)
		}
	}
	if (rows.length) rows[rows.length - 1].divider = false
	return { rows, cells, height, shape: cells.length + shape, branches, loading }
}

/** 从量测矩形映射到内容坐标。等高列表保持常数时间，混排只查找触点所在行。 */
export function menuIndexAt(layout: MenuLayout, box: ElementBox, x: number, y: number): number {
	const dx = x - box.left
	const dy = y - box.top
	if (dx < 0 || dy < 0 || dx >= box.width || dy >= box.height || !layout.rows.length) return -1
	if (layout.rows.length === layout.cells.length && layout.height === MIO_ROW_HEIGHT * layout.rows.length) {
		return Math.floor(dy * layout.rows.length / box.height)
	}
	const offset = dy * layout.height / box.height
	let low = 0
	let high = layout.rows.length - 1
	while (low < high) {
		const mid = (low + high) >> 1
		const row = layout.rows[mid]
		if (offset < row.cells[0].top + row.height) high = mid
		else low = mid + 1
	}
	const cells = layout.rows[low].cells
	return cells[Math.floor(dx * cells.length / box.width)]?.index ?? -1
}
