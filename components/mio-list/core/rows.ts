import type { MioListProps, MioListKey, MioListItemSlot } from '../types'

export interface ListRow<T> extends MioListItemSlot<T> {
	key: string
	type: number
}

/** 数字键、字符串键与位置兜底键互不相撞。 */
export function listKey(value: MioListKey) {
	return typeof value === 'number' ? 'n' + value : 's' + value
}

const identities = new WeakMap<object, number>()
let sequence = 0

/** 同一位置换成另一个无稳定键的对象时，旧行的按压和实测高度不能沿用。 */
function fallbackKey(item: unknown, index: number) {
	const prefix = 'i' + index + '-'
	if (item == null || typeof item !== 'object') return prefix + typeof item + String(item)
	let id = identities.get(item)
	if (id == null) {
		id = ++sequence
		identities.set(item, id)
	}
	return prefix + id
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
	// #ifndef MP-WEIXIN
	const getType = props.virtual === true ? props.itemType : undefined
	// #endif
	return items.map((item, index) => {
		const value = resolveKey(item, index, getKey)
		let key = value == null ? '' : listKey(value)
		if (!key || seen.has(key)) key = fallbackKey(item, index)
		else seen.add(key)
		let type = 0
		// #ifndef MP-WEIXIN
		if (getType) {
			const result = getType(item, index)
			if (Number.isSafeInteger(result) && result >= 0) type = result
		}
		// #endif
		return { key, item, index, type }
	})
}

/** 无行插槽时展示文本、数字或对象标题。 */
export function listLabel(item: unknown): string {
	const label = item != null && typeof item === 'object' ? (item as { title?: unknown }).title : item
	return typeof label === 'string' || typeof label === 'number' ? String(label) : ''
}
