// 同一时刻只登记一个展开或拖动中的行。
type OpenRow = { close : () => void, locked : () => boolean }
let current : OpenRow | null = null

export const closeOthers = (self : () => void) : boolean => {
	const row = current
	if (row == null || row.close === self) return true
	if (row.locked()) return false
	row.close()
	return current == null || current.close === self
}

export const markOpen = (self : () => void, locked : () => boolean) : boolean => {
	if (!closeOthers(self)) return false
	current = { close: self, locked }
	return true
}

export const clearOpen = (self : () => void) => {
	if (current?.close === self) current = null
}
