import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, shallowReactive, shallowRef, watch, type ComputedRef, type ShallowRef, type Slots } from 'vue'
import type { ListContext, ListLine } from '@/shared/mio/list-context'
import type { ListRow } from './rows'

interface DividerOptions {
	variant: ListContext['variant']
	background: ListContext['background']
	dataMode: ComputedRef<boolean>
	virtual: ComputedRef<boolean>
	prefix: string
	getRows(): ListRow<unknown>[]
	sourceKey(): string | number | undefined
	slots: Slots
}

type Press = { position?: number, cancel: () => void }

/** 只登记已挂载的行，换序时仅更新分组边界。 */
export function useListDividers({ variant, background, dataMode, virtual, prefix, getRows, sourceKey, slots }: DividerOptions) {
	const content = shallowRef<UniElement | null>(null)
	const lines = new Map<UniElement | ListLine, ListLine>()
	const presses = new Map<ListLine, Press>()
	const explicitCount = shallowRef(0)
	const hasExplicitDivider = computed(() => explicitCount.value > 0)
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
		if (!mounted || !lines.size) return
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

	/** 同一批复用结束后锚点才指向新内容，只在列表侧排一次检查。 */
	function reuse() {
		if (scheduled || !lines.size || !virtual.value) return
		scheduled = true
		nextTick(() => {
			scheduled = false
			if (virtual.value) syncLines()
		})
	}

	/** 只跟踪数据行尚未结束的触点，换源或复用时撤销旧操作。 */
	function track(line: ListLine, cancel?: () => void) {
		if (!cancel) {
			presses.delete(line)
			return
		}
		if (!dataMode.value || line.direct) return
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
	function useLine(row: ShallowRef<UniElement | null>, explicit: () => boolean) {
		// 内置只读文本行直接按下标绘制，沿用同一份行偏好。
		if (dataMode.value && !slots.item) return
		// 默认关线时仍可单行开启。只计已挂载的显式顶线，换序不依赖登记顺序。
		watch(explicit, (enabled, _, cleanup) => {
			if (!enabled) return
			explicitCount.value++
			cleanup(() => { explicitCount.value-- })
		}, { immediate: true })
		const line = shallowReactive<ListLine>({ first: false })
		// #ifdef WEB
		if (!virtual.value) line.direct = true
		// #endif
		// #ifdef MP-WEIXIN
		if (!dataMode.value) line.direct = true
		// #endif
		if (line.direct) return line
		let key: UniElement | ListLine
		onMounted(() => {
			// #ifdef APP
			// 登记后由 syncLines 按实际顺序标记末行。
			line.last = false
			// #endif
			key = row.value ?? line
			lines.set(key, line)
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
			// #ifdef MP-WEIXIN
			if (!edges.first) syncLines()
			// #endif
		})
		return line
	}

	// #ifdef MP-WEIXIN
	/** 缺失或重复的业务键按位置兜底，需再核对原数据。 */
	function replaced(old: ListRow<unknown> | undefined, row: ListRow<unknown> | undefined) {
		return row?.key !== old?.key || (row?.key.startsWith('i') && row.item !== old?.item)
	}
	// #endif

	// 微信会在原位置投影新数据。优先只核对按住的位置，混排时才核对原窗口。
	watch([getRows, () => virtual.value ? sourceKey() : undefined], ([current, source], [previous, oldSource]) => {
		// 不同数据源可能使用相同的业务键。
		if (source !== oldSource) for (const press of presses.values()) press.cancel()
		// #ifdef MP-WEIXIN
		let changed: boolean | undefined
		for (const { position, cancel } of presses.values()) {
			if (position == null) {
				changed ??= previous.some((row, index) => replaced(row, current[index]))
				if (changed) cancel()
			} else if (replaced(previous[position], current[position])) cancel()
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
	onUpdated(() => { if (!virtual.value) syncLines() })
	// #endif
	const group: ListContext = { variant, virtual, background, hasExplicitDivider, useLine, track, recycle, reuse }
	return { content, group }
}
