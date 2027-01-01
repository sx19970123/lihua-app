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
	const firstId = prefix + '0'
	let mounted = false
	let scheduled = false
	const edges: { first?: ListLine, last?: ListLine } = {}

	/** 单行可以同时是首行和末行，移动时只通知边界发生变化的行。 */
	function setEdge(side: 'first' | 'last', line?: ListLine) {
		const previous = edges[side]
		if (line === previous) return
		if (previous) previous[side] = false
		edges[side] = line
		if (line) line[side] = true
	}

	/** 虚拟行以原数组的第一个锚点为准。 */
	function syncLines() {
		if (!mounted) return
		if (!virtual.value) return cells.sync()
		if (!lines.size) return
		// #ifndef MP-WEIXIN
		if (content.value) {
			let container: UniElement | null = content.value
			if (virtual.value) {
				// #ifdef APP
				container = uni.getElementById(firstId)
				// #endif
				// #ifdef WEB
				container = (container as unknown as HTMLElement).querySelector('#' + firstId) as UniElement | null
				// #endif
			}
			const children = container?.children
			setEdge('first', children?.length ? lines.get(children[0]) : undefined)
			// #ifdef APP
			// 复用窗口的末项可以随时滚动到屏幕中间，不能为它加圆角。
			setEdge('last', !virtual.value && children?.length ? lines.get(children[children.length - 1]) : undefined)
			// #endif
			return
		}
		// #endif
		const atTop = !virtual.value || getRows()[0]?.index === 0
		setEdge('first', atTop ? lines.values().next().value : undefined)
	}

	/** 插槽增删和原生行复用都等同一批节点提交后再检查。 */
	function scheduleSync() {
		if (scheduled) return
		scheduled = true
		nextTick(() => {
			scheduled = false
			syncLines()
		})
	}

	/** 同一批复用结束后锚点才指向新内容，只在列表侧排一次检查。 */
	function reuse() {
		if (lines.size && virtual.value) scheduleSync()
	}

	/** 只跟踪数据行尚未结束的触点，换源或复用时撤销旧操作。 */
	function track(line: ListLine, cancel?: () => void) {
		if (!cancel) {
			presses.delete(line)
			return
		}
		if (!dataMode.value) return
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

	/** 释放被回收的行及其触点。 */
	function recycle(line: ListLine) {
		if (edges.first === line) setEdge('first')
		if (edges.last === line) setEdge('last')
		presses.delete(line)
	}

	/** 在行的生命周期中登记和清理，无须为全量数据创建分隔线状态。 */
	function useLine(row: ShallowRef<UniElement | null>, inset: () => number | false) {
		const line = shallowReactive<ListLine>({ first: false })
		if (!virtual.value) {
			line.inset = inset
			// #ifdef MP-WEIXIN
			line.id = prefix + 'cell-' + ++sequence
			// #endif
		}
		let key: UniElement | ListLine
		onMounted(() => {
			// #ifdef APP
			// 登记后由 syncLines 按实际顺序标记末行。
			line.last = false
			// #endif
			key = row.value ?? line
			lines.set(key, line)
			if (!virtual.value) {
				if (mounted) scheduleSync()
				return
			}
			// #ifdef MP-WEIXIN
			// 投影进来的行可以比列表晚挂载。
			if (lines.size === 1) syncLines()
			// #endif
			// #ifndef MP-WEIXIN
			if (mounted && virtual.value && !edges.first) reuse()
			// #endif
		})
		onBeforeUnmount(() => {
			recycle(line)
			lines.delete(key)
			if (line.inset) {
				if (mounted) scheduleSync()
				return
			}
			// #ifdef MP-WEIXIN
			if (!edges.first) syncLines()
			// #endif
		})
		return line
	}

	// 微信会在原位置投影新数据。优先只核对按住的位置，混排时才核对原窗口。
	watch([getRows, () => virtual.value ? sourceKey() : undefined], ([current, source], [previous, oldSource]) => {
		// 不同数据源可能使用相同的业务键。
		if (source !== oldSource) for (const press of presses.values()) press.cancel()
		// #ifdef MP-WEIXIN
		let changed: boolean | undefined
		for (const { position, cancel } of presses.values()) {
			if (position == null) {
				changed ??= previous.some((row, index) => row.key !== current[index]?.key)
				if (changed) cancel()
			} else if (previous[position]?.key !== current[position]?.key) cancel()
		}
		if (current[0]?.index === previous[0]?.index) return
		syncLines()
		// #endif
		// #ifndef MP-WEIXIN
		// 原生单元换序时可能只移动节点，不触发复用。
		if (!virtual.value || current[0]?.key === previous[0]?.key) return
		reuse()
		// #endif
	}, { flush: 'post' })
	onMounted(() => {
		mounted = true
		syncLines()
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
	const group: ListContext = { variant, virtual, background, useLine, paint: cells.paint, track, recycle, reuse }
	return { content, group, layout: cells }
}
