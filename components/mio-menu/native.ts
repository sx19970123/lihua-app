import { resolveNativeIcon } from '@/components/mio-icon/index'
import { layoutMenu } from './core/layout'
import type { MioMenuOption, MioMenuOptions } from './types'

type NativeItem = {
	id: string, label: string, icon: string, checked: boolean, disabled: boolean,
	danger: boolean, keep: boolean, branch: boolean
}
type NativeGroup = { size: 'large' | 'medium' | 'small', items: NativeItem[] }
type NativeSource = { button: object } | { previewRadius?: number, previewRow?: boolean }
type Action = { option: MioMenuOption, branch: boolean }
export type NativeMenu = { payload: string, actions: Map<string, Action> }

/** 横排按系统能显示的数量均分，避免多出的快捷项被改成纵向操作。 */
function shortcuts(groups: NativeGroup[], items: NativeItem[]) {
	const caption = items.some(item => !!item.label)
	const rows = Math.ceil(items.length / (caption ? 3 : 4))
	const columns = Math.ceil(items.length / rows)
	for (let i = 0; i < items.length; i += columns) {
		groups.push({ size: caption ? 'medium' : 'small', items: items.slice(i, i + columns) })
	}
}

/** 每一级使用同一份分组规则，分支路径区分不同父级和不同类型的键。 */
export function mapNativeMenu(options: MioMenuOptions) {
	const actions = new Map<string, Action>()
	const levels: Record<string, NativeGroup[]> = {}
	const ancestors = new Set<MioMenuOptions>()

	/** 原生仅支持整层等待。混合加载行或指定了加载文字时沿用自绘菜单。 */
	function collect(options: MioMenuOptions, path: MioMenuOption['key'][]): boolean {
		if (ancestors.has(options)) return false
		const { rows, cells } = layoutMenu(options, 0)
		const groups: NativeGroup[] = []
		levels[JSON.stringify(path)] = groups
		if (cells.length === 1 && cells[0].option.loading && !cells[0].option.label) return true
		ancestors.add(options)
		const keys = new Set<MioMenuOption['key']>()
		let items: NativeItem[] = []
		for (const row of rows) {
			for (const { option, branch } of row.cells) {
				const key = option.key
				if (option.loading || keys.has(key) || (typeof key === 'number' && !Number.isFinite(key))) return false
				// 系统可勾选操作项，但有子菜单的入口无法同时展示勾选。
				if (branch && !option.disabled && option.checked) return false
				keys.add(key)
				const icon = resolveNativeIcon(option.icon)
				if (option.icon && !icon) return false
				const next = [...path, key]
				const id = JSON.stringify(next)
				if (!option.disabled) {
					actions.set(id, { option, branch })
					if (branch && option.children && !collect(option.children, next)) return false
				}
				items.push({ id, label: option.label, icon, checked: !!option.checked, disabled: !!option.disabled,
					danger: !!option.danger, keep: option.closeOnSelect === false, branch })
			}
			if (row.horizontal) shortcuts(groups, items)
			else if (row.divider) groups.push({ size: 'large', items })
			else continue
			items = []
		}
		if (items.length) groups.push({ size: 'large', items })
		ancestors.delete(options)
		return true
	}

	if (!collect(options, [])) return null
	return { levels, actions }
}

/** 长按预览等一次性请求直接生成完整快照。 */
export function buildNativeMenu(options: MioMenuOptions, source?: NativeSource): NativeMenu | null {
	const menu = mapNativeMenu(options)
	return menu == null ? null : { payload: JSON.stringify({ ...source, levels: menu.levels }), actions: menu.actions }
}

/** 只在当前数据仍有这个入口或操作时转发。不同层级和数字、字符串键各自独立。 */
export function nativeSelection(model: NativeMenu | null, event: string, path: string) {
	const entry = model?.actions.get(path)
	if (entry == null) return null
	if ((event === 'expand' && entry.branch) || (event === 'select' && !entry.branch)) return entry.option
	return null
}
