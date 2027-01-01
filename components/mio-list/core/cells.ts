import { computed, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'
import type { ListLine } from '@/shared/mio/list-context'
import { useCellHighlight } from '@/shared/mio/cell/index'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
import { weixinScope } from '@/utils/mio/components/measure'
// #endif

type Order = (ListLine | undefined)[]

/** 普通插槽按布局顺序登记。每行描述自己的顶线，CellGroup 按前一行的下标绘制。 */
export function useListCells(lines: Map<UniElement | ListLine, ListLine>,
	content: ShallowRef<UniElement | null>, dataMode: ComputedRef<boolean>) {
	const grid = shallowRef<{ grid: UniElement | null } | null>(null)
	const order = shallowRef<Order>([])
	const { activeIndex, activeClass, highlight } = useCellHighlight()
	const dividers = computed(() => order.value.slice(1).map(line => line?.inset?.() ?? false))

	/** 只在行序变化时写入。按住换序时保留原行，移除时撤销其高亮。 */
	function apply(next: Order) {
		const previous = order.value
		if (previous.length === next.length && previous.every((line, i) => line === next[i])) return
		const held = previous[activeIndex.value]
		next.forEach((line, index) => {
			if (!line) return
			line.index = index
			line.first = index === 0
			line.last = index === next.length - 1
			const above = next[index - 1]?.bottom
			if (line.above !== above) line.above = above
		})
		for (const line of previous) {
			if (line && line.index != null && next[line.index] !== line) {
				line.index = undefined
				line.first = false
				line.last = false
				line.above = undefined
			}
		}
		order.value = next
		if (held) {
			if (held.index == null) highlight(activeIndex.value, '')
			else activeIndex.value = held.index
		}
	}

	// #ifdef MP-WEIXIN
	const owner = getCurrentInstance()?.proxy
	let revision = 0
	/** 微信无法读取插槽 children。只取标识校正带 key 的插入和换序，不逐行测量。 */
	function sync() {
		const id = ++revision
		const entries = Array.from(lines.values())
		if (!owner || !entries.length || dataMode.value || !uni.createSelectorQuery) return apply(entries)
		const byId = new Map(entries.map(line => [line.id, line] as const))
		if (entries.length !== order.value.length || order.value.some(line => !byId.has(line?.id))) apply(entries)
		const query = uni.createSelectorQuery().in(weixinScope(owner))
		query.selectAll('.mio-list-content >>> .mio-list-anchor').fields({ dataset: true }, null)
		query.exec(result => {
			if (id !== revision) return
			const next: Order = []
			for (const item of result[0] ?? []) {
				const line = byId.get(item.dataset?.mioCell)
				if (line) next.push(line)
			}
			if (next.length === entries.length) apply(next)
		})
	}
	// #endif
	// #ifndef MP-WEIXIN
	/** 普通内容块也占一行。网格在所有插槽节点之后追加分割线。 */
	function sync() {
		if (!lines.size) return apply([])
		const children = (grid.value?.grid ?? content.value)?.children
		if (!children) return apply(Array.from(lines.values()))
		const previous = order.value
		let next: Order | undefined
		let i = 0
		for (; i < children.length; i++) {
			const child = children[i]
			const line = lines.get(child)
			if (!line && child.classList && Array.from(child.classList).includes('mio-cell-track')) break
			if (!next && (i >= previous.length || previous[i] !== line)) next = previous.slice(0, i)
			next?.push(line)
		}
		if (next) apply(next)
		else if (i < previous.length) apply(previous.slice(0, i))
	}
	// #endif

	// 带 key 的插槽可直接移动 DOM，List 自身不一定更新。只观察网格直接子节点的变化。
	watch(grid, (group, _, cleanup) => {
		if (!group) {
			// #ifdef MP-WEIXIN
			revision++
			// #endif
			apply([])
			return
		}
		// #ifdef WEB
		if (group.grid && typeof MutationObserver !== 'undefined') {
			const observer = new MutationObserver(sync)
			observer.observe(group.grid as unknown as Element, { childList: true })
			cleanup(() => observer.disconnect())
		}
		// #endif
	}, { flush: 'post' })

	/** 旧行释放时只允许撤回自己的高亮。 */
	function paint(line: ListLine, color: string) {
		if (line.index != null) highlight(line.index, color)
	}
	return { grid, order, dividers, activeIndex, activeClass, sync, paint }
}
