import { nextTick, onBeforeUnmount, onMounted, onUpdated, shallowReactive, shallowRef, watch, type ComputedRef, type Slots } from 'vue'
import type { ListContext, ListFeedback, ListLine } from '@/shared/mio/list-context'
import type { ListRow } from './rows'

interface DividerOptions {
	variant: ListContext['variant']
	dataMode: ComputedRef<boolean>
	virtual: ComputedRef<boolean>
	prefix: string
	getRows(): ListRow<unknown>[]
	sourceKey(): string | number | undefined
	slots: Slots
}

type Press = { silent: boolean, below?: ListLine, position?: number, timer?: ReturnType<typeof setTimeout>, cancel: () => void }

/** 分隔线归属下方的行。只登记已挂载的行，按下时才关联相邻两条线。 */
export function useListDividers({ variant, dataMode, virtual, prefix, getRows, sourceKey, slots }: DividerOptions) {
	const content = shallowRef<UniElement | null>(null)
	const lines = new Map<UniElement | ListLine, ListLine>()
	const presses = new Map<ListLine, Press>()
	const firstId = prefix + '0'
	let mounted = false
	let scheduled = false
	let first: ListLine | undefined

	/** 首行变化只通知原首行和新首行。 */
	function setFirst(line?: ListLine) {
		if (line === first) return
		if (first) first.first = false
		first = line
		if (line) line.first = true
	}

	/** 换序时只核对正在按压的行和实际首行。虚拟行以原数组的第一个锚点为准。 */
	function syncLines() {
		if (!mounted || !lines.size) return
		if (presses.size) for (const [line, press] of presses) link(line, press)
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
			const element = container?.children[0]
			setFirst(element ? lines.get(element) : undefined)
			return
		}
		// #endif
		const atTop = !virtual.value || getRows()[0]?.index === 0
		setFirst(atTop ? lines.values().next().value : undefined)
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

	// #ifndef MP-WEIXIN
	/** 不越过插槽里的其他内容块。虚拟行只看本单元和下一单元。 */
	function nextElement(element: UniElement) {
		let sibling = element.nextElementSibling
		// #ifdef APP
		// iOS Vapor 可能没有兄弟节点接口。挂载顺序在换序和回收后不可靠。
		if (sibling === undefined) {
			const children = element.parentElement?.children
			if (!children) return
			const index = children.indexOf(element)
			if (index < 0) return
			sibling = children[index + 1]
		}
		// #endif
		if (sibling || !virtual.value) return sibling
		const cell = element.parentElement
		let below = cell?.nextElementSibling
		// #ifdef APP
		if (cell && below === undefined) {
			const id = cell.getAttribute('id')
			if (!id?.startsWith(prefix)) return
			below = uni.getElementById(prefix + (Number(id.slice(prefix.length)) + 1))
		}
		// #endif
		return below?.children[0]
	}
	// #endif

	/** 只在按下或已有按压需要重新关联时查找邻行。 */
	function next(line: ListLine, press: Press) {
		if (line.direct) return
		// #ifndef MP-WEIXIN
		if (line.row.value) {
			const below = nextElement(line.row.value)
			return below ? lines.get(below) : undefined
		}
		// #endif
		// 微信没有同步兄弟节点。仅按下时在已挂载行中找一次，记住插槽位置。
		const entries = lines.values()
		let position = 0
		for (const entry of entries) {
			if (entry === line) {
				// 插槽可以混排标题或其他内容，此时行的登记序号不能当作数据下标。
				press.position = lines.size === getRows().length ? position : undefined
				return entries.next().value
			}
			position++
		}
	}

	/** 连续按相邻行时，共用的顶线由最后结束的反馈恢复。 */
	function restore(line?: ListLine) {
		if (!line || presses.get(line)?.silent === false) return
		for (const other of presses.values()) if (other.below === line) return
		line.hidden = false
	}

	/** 只在相邻行真正改变时移交它的顶线。 */
	function link(line: ListLine, press: Press) {
		if (press.silent) return
		const below = next(line, press)
		const previous = press.below
		if (previous === below) return
		press.below = below
		restore(previous)
		if (below) below.hidden = true
	}

	/** 释放本次按压占用的两条线和保留计时。 */
	function release(line: ListLine) {
		const press = presses.get(line)
		if (!press) return
		if (press.timer != null) clearTimeout(press.timer)
		presses.delete(line)
		if (press.silent) return
		restore(press.below)
		restore(line)
	}

	/** 松手跟随原生按压保留时间，取消和自绘按压立即恢复。 */
	function feedback(line: ListLine, phase: ListFeedback, stay: number, cancel: () => void) {
		if (phase === 'track' && (!dataMode.value || line.direct)) return
		if (phase === 'cancel' && !presses.size) return
		if (phase === 'end' && stay > 0) {
			const press = presses.get(line)
			if (press) press.timer ??= setTimeout(() => release(line), stay)
			return
		}
		release(line)
		if (phase !== 'start' && phase !== 'track') return
		const press: Press = { cancel, silent: phase === 'track' }
		presses.set(line, press)
		if (press.silent) {
			// #ifdef MP-WEIXIN
			next(line, press)
			// #endif
			return
		}
		line.hidden = true
		link(line, press)
	}

	/** 复用前解除上下两边的关联，旧触点不能改变新内容。 */
	function recycle(line: ListLine) {
		if (first === line) setFirst()
		if (!presses.size && !line.hidden) return
		release(line)
		if (!line.hidden) return
		for (const press of presses.values()) if (press.below === line) press.below = undefined
		line.hidden = false
	}

	/** 在行的生命周期中登记和清理，无须为全量数据创建分隔线状态。 */
	function useLine(row: ListLine['row']) {
		// 内置只读文本行直接按下标绘制，沿用同一份行偏好。
		if (dataMode.value && !slots.item) return
		const line = shallowReactive<ListLine>({ row, first: false, hidden: false })
		// #ifdef WEB
		if (!virtual.value) line.direct = true
		// #endif
		// #ifdef MP-WEIXIN
		if (!dataMode.value) line.direct = true
		// #endif
		if (line.direct) return line
		let key: UniElement | ListLine
		onMounted(() => {
			key = row.value ?? line
			lines.set(key, line)
			// #ifdef MP-WEIXIN
			// 投影进来的行可以比列表晚挂载。
			if (lines.size === 1 || presses.size) syncLines()
			// #endif
			// #ifndef MP-WEIXIN
			if (mounted && virtual.value && !first) reuse()
			// #endif
		})
		onBeforeUnmount(() => {
			recycle(line)
			lines.delete(key)
			// #ifdef MP-WEIXIN
			if (!first || presses.size) syncLines()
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
		if (!virtual.value || (!presses.size && current[0]?.key === previous[0]?.key)) return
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
	const group: ListContext = { variant, useLine, feedback, recycle, reuse }
	return { content, group }
}
