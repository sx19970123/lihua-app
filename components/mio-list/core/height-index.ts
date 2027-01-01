import { MIO_ROW_HEIGHT } from '@/utils/mio/tokens'

type Cell = { key: string }

/** 微信滚动容器只保留视口附近的行。前缀和存储实测高度与预估值的差，单行更新不重算整张表。 */
export function createHeightIndex() {
	let keys: Cell[] = []
	let sizes = new Map<string, number>()
	let delta: number[] = []
	let step = 0

	/** 只有实测高度偏离默认行高时，才需要按数据量分配前缀和。 */
	function allocate() {
		delta = new Array<number>(keys.length + 1).fill(0)
		step = 1
		while (step * 2 <= keys.length) step *= 2
	}

	/** 仅同宽同源时保留仍在列表中的已测行。 */
	function replace(rows: Cell[], clear = false) {
		keys = rows
		if (clear || !sizes.size || !rows.length) {
			sizes.clear()
			delta.length = 0
			return
		}
		allocate()
		const retained = new Map<string, number>()
		// 顺序合并子区间，排序或追加数据后一次重建。
		for (let i = 1; i <= rows.length; i++) {
			const key = rows[i - 1].key
			const height = sizes.get(key)
			if (height != null) {
				retained.set(key, height)
				delta[i] += height - MIO_ROW_HEIGHT
			}
			const parent = i + (i & -i)
			if (parent <= rows.length) delta[parent] += delta[i]
		}
		sizes = retained
	}

	/** 视图层暂时不可量取时沿用最后一次有效值。 */
	function measure(index: number, height: number) {
		const row = keys[index]
		if (!row || !Number.isFinite(height) || height <= 0) return false
		const previous = sizes.get(row.key) ?? MIO_ROW_HEIGHT
		if (Math.abs(height - previous) < 0.01) return false
		if (height === MIO_ROW_HEIGHT) sizes.delete(row.key)
		else sizes.set(row.key, height)
		if (!delta.length) allocate()
		for (let i = index + 1; i <= keys.length; i += i & -i) delta[i] += height - previous
		return true
	}

	/** 第 index 项的起点，传入行数可得到总高。 */
	function offset(index: number) {
		let sum = index * MIO_ROW_HEIGHT
		if (!sizes.size) return sum
		for (let i = index; i > 0; i -= i & -i) sum += delta[i]
		return sum
	}

	/** 从大到小试探整段高度，落在分隔处时取下一行。 */
	function indexAt(top: number) {
		if (!sizes.size) return Math.max(0, Math.min(keys.length - 1, Math.floor(top / MIO_ROW_HEIGHT)))
		let index = 0
		let diff = 0
		for (let size = step; size >= 1; size >>= 1) {
			const next = index + size
			if (next < keys.length && next * MIO_ROW_HEIGHT + diff + delta[next] <= top) {
				diff += delta[next]
				index = next
			}
		}
		return index
	}

	/** 视口上下各预渲染一屏半，留出逻辑层与视图层的通信时间。 */
	function range(top: number, height: number) {
		const total = offset(keys.length)
		top = Math.max(0, Math.min(top, total - height))
		const start = indexAt(Math.max(0, top - height * 1.5))
		const end = Math.min(keys.length, indexAt(top + height * 2.5) + 1)
		return { start, end, before: offset(start), after: total - offset(end) }
	}

	return { get rows() { return keys }, replace, measure, offset, indexAt, range }
}
