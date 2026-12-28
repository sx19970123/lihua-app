import type { Column } from '../roll'

const suffix = '-slot'

/** Android Vapor 会合并短时间内的模板更新。连发复用同一个字位，在 Motion 采样时同步写位移。 */
export function followDigits(nodes: UniElement[], prefix: string) {
	const slots = new Map<string, UniElement>()
	for (const node of nodes ?? []) {
		if (!node?.style?.setProperty || node.isConnected === false) continue
		const id = node?.getAttribute?.('id')
		if (id?.startsWith(prefix) && id.endsWith(suffix)) slots.set(id.slice(prefix.length, -suffix.length), node)
	}
	if (!slots.size) return
	const moving = new Set<UniElement>()

	/** 未移动的高位不写样式。新挂载的数位沿用模板，下一档再读取节点。 */
	function write(columns: Column[], height: number) {
		for (const column of columns) {
			const layer = column.layers[0]
			const node = slots.get(column.key)
			if (!node || (!layer?.single && !moving.has(node)) || node.isConnected === false) continue
			const y = layer?.single ? layer.y * height : 0
			if (!y && !moving.has(node)) continue
			node.style.setProperty('transform', 'translateY(' + y + 'px)')
			if (y) moving.add(node)
			else moving.delete(node)
		}
	}

	/** 中途停止可能没有最后一帧，只复位仍在移动的字位。 */
	function reset() {
		for (const node of moving) {
			if (node.isConnected !== false) node.style.setProperty('transform', 'translateY(0px)')
		}
		moving.clear()
	}
	return { write, reset }
}
