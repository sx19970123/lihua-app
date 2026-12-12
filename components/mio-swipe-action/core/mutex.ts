// 每页只登记一个展开或拖动中的行，页面隐藏不会锁住新页面。
type OpenRow = { close: () => void, locked: () => boolean }
const openRows = new Map<UniPage | null, OpenRow>()

// 同页上一行忙碌时保留现场，拒绝打开新行。
export function closeOthers(page: UniPage | null, self: () => void): boolean {
	const row = openRows.get(page)
	if (row == null || row.close === self) return true
	if (row.locked()) return false
	row.close()
	const current = openRows.get(page)
	return current == null || current.close === self
}

// 只在旧行成功收起后登记新行。
export function markOpen(page: UniPage | null, self: () => void, locked: () => boolean): boolean {
	if (!closeOthers(page, self)) return false
	openRows.set(page, { close: self, locked })
	return true
}

// 旧行收尾时不能清掉后来打开的行。
export function clearOpen(page: UniPage | null, self: () => void) {
	if (openRows.get(page)?.close === self) openRows.delete(page)
}
