import { nextTick, onBeforeUnmount, onMounted, onUpdated, shallowReactive, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'
import type { ListContext, ListLine } from '@/shared/mio/list-context'
import { useListCells } from './cells'
import type { ListRow } from './rows'

interface DividerOptions {
	variant: ListContext['variant']
	background: ListContext['background']
	dataMode: ComputedRef<boolean>
	virtual: ComputedRef<boolean>
	prefix: string
	getRows(): ListRow<unknown>[]
	sourceKey(): string | number | undefined
}

type Press = { position?: number, cancel: () => void }

/** 只登记已挂载的行，换序时仅更新分组边界。 */
export function useListDividers({ variant, background, dataMode, virtual, prefix, getRows, sourceKey }: DividerOptions) {
	const content = shallowRef<UniElement | null>(null)
	const lines = new Map<UniElement | ListLine, ListLine>()
	const cells = useListCells(lines, content, dataMode)
	const presses = new Map<ListLine, Press>()
	// #ifdef MP-WEIXIN
	let sequence = 0
	// #endif
	let mounted = false
	let scheduled = false

	/** 普通插槽增删时等同一批节点提交后再检查。 */
	function scheduleSync() {
		if (scheduled) return
		scheduled = true
		nextTick(() => {
			scheduled = false
			if (mounted && !virtual.value) cells.sync()
		})
	}

	/** 只跟踪数据行尚未结束的触点，换源或复用时撤销旧操作。 */
	function track(line: ListLine, cancel?: () => void) {
		if (!cancel) {
			presses.delete(line)
			return
		}
		if (!dataMode.value) return
		if (virtual.value && line.index != null) {
			// 按窗口位置记录触点，避免把窗口的首行当成整表首行。
			presses.set(line, { cancel, position: line.index - (getRows()[0]?.index ?? 0) })
			return
		}
		const press: Press = { cancel }
		// #ifdef MP-WEIXIN
		// 微信以窗口位置复用插槽。混排时行序号不能当作数据下标。
		if (lines.size === getRows().length) {
			let position = 0
			for (const entry of lines.values()) {
				if (entry === line) {
					press.position = position
					break
				}
				position++
			}
		}
		// #endif
		presses.set(line, press)
	}

	/** 网格按插槽顺序登记，虚拟单元由各自的外壳直接提供原数组下标。 */
	function useLine(row: ShallowRef<UniElement | null>, inset: () => number | false) {
		const line = shallowReactive<ListLine>({ first: false, inset })
		// #ifdef MP-WEIXIN
		line.id = prefix + 'cell-' + ++sequence
		// #endif
		let key: UniElement | ListLine
		onMounted(() => {
			// #ifdef APP
			line.last = false
			// #endif
			key = row.value ?? line
			lines.set(key, line)
			if (mounted) scheduleSync()
		})
		onBeforeUnmount(() => {
			presses.delete(line)
			lines.delete(key)
			if (mounted) scheduleSync()
		})
		return line
	}

	// 同位置换项、切换数据源或滚出窗口时，旧触点不能提交到新内容。
	watch([getRows, () => virtual.value ? sourceKey() : undefined], ([current, source], [previous, oldSource]) => {
		if (!presses.size) return
		// #ifdef MP-WEIXIN
		let changed: boolean | undefined
		// #endif
		for (const { position, cancel } of presses.values()) {
			if (source !== oldSource) cancel()
			else if (position != null) {
				if (previous[position]?.key !== current[position]?.key || previous[position]?.index !== current[position]?.index) cancel()
			}
			// #ifdef MP-WEIXIN
			else {
				changed ??= previous.some((row, index) => row.key !== current[index]?.key)
				if (changed) cancel()
			}
			// #endif
		}
	}, { flush: 'post' })
	onMounted(() => {
		mounted = true
		if (!virtual.value) cells.sync()
	})
	onBeforeUnmount(() => { mounted = false })
	// #ifdef APP
	// 同一帧可能按下并换序。核对节点顺序，不量测行高。
	onUpdated(() => { if (!virtual.value) cells.sync() })
	// #endif
	// #ifdef MP-WEIXIN
	// 微信位置复用的数据行不需要查询插槽顺序。
	let lastActive = -1
	onUpdated(() => {
		if (dataMode.value) return
		const active = cells.activeIndex.value
		if (active === lastActive) cells.sync()
		lastActive = active
	})
	// #endif
	const group: ListContext = { variant, virtual, background, useLine, paint: cells.paint, track }
	// #ifdef MP-WEIXIN
	group.iconTarget = index => {
		const rows = getRows()
		const row = rows[index - (rows[0]?.index ?? 0)]
		return [index, sourceKey(), row?.key, row?.item]
	}
	// #endif
	return { content, group, layout: cells }
}
