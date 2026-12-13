import { shallowReactive } from 'vue'

// 每页只登记一个展开或拖动中的行，页面隐藏不会锁住新页面。
type OpenRow = { close: () => void, locked: () => boolean }
export type SwipePage = ReturnType<typeof getCurrentPages>[number] | null
const openRows = shallowReactive(new Map<SwipePage, OpenRow>())

// 视图层只跟踪本页当前行及其锁定状态，不订阅逐帧位移。
export function isSwipeLocked(page: SwipePage): boolean {
	return openRows.get(page)?.locked() ?? false
}

// 同页上一行忙碌时保留现场，拒绝打开新行。
export function closeOthers(page: SwipePage, self: () => void): boolean {
	const row = openRows.get(page)
	if (row == null || row.close === self) return true
	if (row.locked()) return false
	row.close()
	const current = openRows.get(page)
	return current == null || current.close === self
}

// 只在旧行成功收起后登记新行。
export function markOpen(page: SwipePage, self: () => void, locked: () => boolean): boolean {
	if (openRows.get(page)?.close === self) return true
	if (!closeOthers(page, self)) return false
	openRows.set(page, { close: self, locked })
	return true
}

// 旧行收尾时不能清掉后来打开的行。
export function clearOpen(page: SwipePage, self: () => void) {
	if (openRows.get(page)?.close === self) openRows.delete(page)
}
