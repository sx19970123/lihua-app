import type { MioListProps, MioListKey, MioListItemSlot } from '../types'

export interface ListRow<T> extends MioListItemSlot<T> {
	key: string
	value: MioListKey | undefined
	type: number
}

/** 支持字段名、取值函数和原始值列表，保留 0 和空字符串。 */
function resolveKey<T>(item: T, index: number, key: MioListProps<T>['itemKey']): MioListKey | undefined {
	let value: unknown = item
	if (typeof key === 'function') value = key(item, index)
	else if (item != null && typeof item === 'object') {
		const record = item as Record<string, unknown>
		value = key == null ? record.id ?? record.key : record[key]
	}
	return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) ? value : undefined
}

/** 同一数据源在两种模式共用键和原始下标。缺值或重复时按位置兜底，避免重用相邻同名行。 */
export function listRows<T>(props: MioListProps<T>): ListRow<T>[] {
	const items = props.items
	if (!items?.length) return []
	const seen = new Set<string>()
	const getKey = props.itemKey
	const getType = props.itemType
	return items.map((item, index) => {
		const value = resolveKey(item, index, getKey)
		const id = typeof value === 'number' ? 'n' + value : 's' + value
		const key = value == null || seen.has(id) ? 'i' + index : id
		seen.add(key)
		const type = getType?.(item, index) ?? 0
		return { key, value, item, index, type: Number.isSafeInteger(type) && type >= 0 ? type : 0 }
	})
}

/** 无行插槽时展示文本、数字或对象标题。 */
export function listLabel(item: unknown): string {
	const label = item != null && typeof item === 'object' ? (item as { title?: unknown }).title : item
	return typeof label === 'string' || typeof label === 'number' ? String(label) : ''
}
