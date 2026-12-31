import { computed, onMounted, onUpdated, shallowRef, watch, type ComponentPublicInstance, type ComputedRef } from 'vue'
import { readRectDimension, weixinScope } from '@/utils/mio/components/measure'
import { MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import { createHeightIndex } from './height-index'
import type { ListRow } from './rows'

type RowBox = { id: string, height: number }
type ViewControls = { top: number, threshold: number, status: string, layout: readonly unknown[] }
type WindowScope = ComponentPublicInstance & {
	createIntersectionObserver?: (options: { initialRatio: number, thresholds: number[] }) => ReturnType<typeof uni.createIntersectionObserver>
}

/** 探针跟随整段内容滚动，正常时露出一半。只有窗口自身增高或变矮才跨过阈值。 */
function observeWindow(owner: ComponentPublicInstance, resize: () => void) {
	const scope = weixinScope(owner) as WindowScope
	const options = { initialRatio: 0.5, thresholds: [0.25, 0.75] }
	let observer: ReturnType<typeof uni.createIntersectionObserver> | undefined
	try {
		// 优先使用组件实例，避免选择器落到页面作用域。
		observer = scope.createIntersectionObserver?.(options) ?? uni.createIntersectionObserver?.(owner, options)
		if (!observer) return
		observer.relativeTo('.mio-list-sensor').observe('.mio-list-probe', entry => {
			if (entry.intersectionRatio <= 0.25 || entry.intersectionRatio >= 0.75) resize()
		})
		return observer
	} catch {
		observer?.disconnect()
		return
	}
}

/** 微信将 list-view 编译为 scroll-view，只提交可视区附近的插槽和上下占位。 */
export function useWeixinWindow<T>(owner: ComponentPublicInstance | null, active: ComputedRef<boolean>,
	rows: ComputedRef<ListRow<T>[]>, prefix: string, moveTo: (top: number) => void, controls?: ComputedRef<ViewControls>) {
	const sizes = createHeightIndex()
	let width = 0
	let height = MIO_ROW_HEIGHT * 12
	let top = 0
	let revision = 0
	let scheduled = false
	let pending = false
	let measuring = false
	let disposed = false
	let observed = false
	let probeRevision = -1
	let resizeTimer: ReturnType<typeof setTimeout> | undefined
	let scrollHeight = 0
	const range = shallowRef(sizes.range(0, height))
	const probe = shallowRef(0)
	const cells = computed(() => rows.value.slice(range.value.start, range.value.end))

	/** 在一行内部滚动时不重复向视图层发送相同窗口。 */
	function update() {
		const next = sizes.range(top, height)
		const old = range.value
		if (next.start !== old.start || next.end !== old.end || next.before !== old.before || next.after !== old.after) {
			range.value = next
			revision++
			// 换窗时一起提交预估位置，命中缓存时不再单独更新探针。
			if (observed) probe.value = sizes.offset(next.end) - next.before
		}
	}

	/** 一轮更新只调整一次滚动位置，保留首个可见行相对视口的距离。 */
	function anchor(offset: number) {
		if (Math.abs(top - offset) < 0.5) return
		top = Math.max(0, offset)
		moveTo(top)
	}

	/** 只接受当前窗口的完整回包，宽度改变后换行高度需要重新估计。 */
	function apply(box: unknown, visible: RowBox[]) {
		const w = readRectDimension(box, 'width')
		const h = readRectDimension(box, 'height')
		if (!w || !h || !Array.isArray(visible)) return
		const first = sizes.indexAt(top)
		const inset = top - sizes.offset(first)
		if (width && width !== w) sizes.replace(rows.value, true)
		height = h
		width = w
		const previous = range.value
		const start = previous.start
		for (let i = 0; i < visible.length; i++) {
			const row = visible[i]
			if (row?.id === prefix + (start + i)) sizes.measure(start + i, row.height)
		}
		anchor(sizes.offset(first) + inset)
		update()
		if (observed && previous === range.value) {
			const extent = sizes.offset(previous.end) - previous.before
			if (probe.value !== extent) {
				probeRevision = revision
				probe.value = extent
			}
		}
	}

	/** 查询与提交串行，等待期间的更新只追加最近一次。 */
	function measure() {
		scheduled = false
		if (disposed || !active.value || !owner || !rows.value.length) return
		if (measuring) {
			pending = true
			return
		}
		measuring = true
		const token = revision
		/** 释放在途状态，旧窗口或卸载后的结果不再生效。 */
		function finish(result?: unknown[]) {
			measuring = false
			if (disposed || !active.value) return
			if (token === revision && result) apply(result[0], result[1] as RowBox[])
			if (pending) {
				pending = false
				schedule()
			}
		}
		try {
			const query = uni.createSelectorQuery().in(weixinScope(owner))
			if (!query) return finish()
			query.select('.mio-list-viewport')?.boundingClientRect()
			query.selectAll('.mio-list-cell')?.boundingClientRect()
			query.exec(finish)
		} catch { finish() }
	}

	/** 只在跨行、插槽更新或布局变化时取一批尺寸。 */
	function schedule() {
		if (disposed || scheduled || !active.value || !owner || !rows.value.length) return
		cancelResize()
		scheduled = true
		owner.$nextTick(measure)
	}

	/** 连续增高时限制跨层查询频率。尺寸稳定后不再安排下一轮。 */
	function scheduleResize() {
		if (disposed || scheduled || resizeTimer != null || !active.value || !rows.value.length) return
		resizeTimer = setTimeout(() => {
			resizeTimer = undefined
			schedule()
		}, 64)
	}

	/** 换源、切换模式和正常的窗口更新均可替代尚未执行的补测。 */
	function cancelResize() {
		if (resizeTimer != null) clearTimeout(resizeTimer)
		resizeTimer = undefined
	}

	// 等视图层的窗口节点就绪再观察。滚动换行时继续使用同一个观察器。
	onMounted(() => {
		if (!owner) return
		watch(() => active.value && rows.value.length > 0, (enabled, _, cleanup) => {
			if (!enabled) return
			let stopped = false
			let observer: ReturnType<typeof observeWindow>
			cleanup(() => {
				stopped = true
				observed = false
				cancelResize()
				observer?.disconnect()
			})
			owner.$nextTick(() => {
				if (disposed || stopped) return
				observer = observeWindow(owner, () => { if (!stopped) scheduleResize() })
				observed = observer != null
			})
		}, { immediate: true, flush: 'post' })
	})

	/** 滚动目标和原生回报共用同一个窗口选择过程。 */
	function scroll(offset: number, contentHeight?: number) {
		if (!Number.isFinite(offset)) return
		top = Math.max(0, offset)
		update()
		// 无相交监听时，借原生滚动事件的总高变化补测。
		if (!observed && contentHeight != null && Number.isFinite(contentHeight) && contentHeight > 0) {
			if (scrollHeight && Math.abs(contentHeight - scrollHeight) >= 1) scheduleResize()
			scrollHeight = contentHeight
		}
	}

	/** 换源时释放旧高度，清除待消费的定位结果。 */
	function reset(offset: number) {
		cancelResize()
		revision++
		pending = false
		scrollHeight = 0
		sizes.replace(active.value ? rows.value : [], true)
		scroll(offset)
	}

	/** 显式定位和数据更新共用同一版高度表。先定位时，后续更新无需再恢复旧锚点。 */
	function offset(index: number) {
		if (sizes.rows !== rows.value) {
			revision++
			sizes.replace(rows.value)
		}
		return sizes.offset(index)
	}

	watch(() => active.value ? rows.value : null, (current, previous) => {
		if (!current) return reset(0)
		if (!previous || current === sizes.rows) return
		revision++
		const first = sizes.indexAt(top)
		const key = sizes.rows[first]?.key
		const inset = top - sizes.offset(first)
		sizes.replace(current)
		let offset = top
		if (key != null && top > 0) {
			// 下标未变时，上方替换或移除的实测高度也可能改变当前项的起点。
			const index = current[first]?.key === key ? first : current.findIndex(row => row.key === key)
			if (index !== -1) offset = sizes.offset(index) + inset
		}
		anchor(Math.min(offset, Math.max(0, sizes.offset(current.length) - height)))
		update()
	})

	let rendered = -1
	let previousControls: ViewControls | undefined

	/** 同窗内改变滚动指令、触底阈值或页脚状态不影响行高，插槽与窗口更新仍需校准。 */
	function afterRender() {
		if (!active.value) return
		const next = controls?.value
		if (probeRevision === revision) scheduleResize()
		else if (rendered !== revision || previousControls === next || previousControls?.layout !== next?.layout) schedule()
		rendered = revision
		previousControls = next
		probeRevision = -1
	}
	onMounted(afterRender)
	onUpdated(afterRender)

	/** 页面卸载后让已发出的异步查询失效。 */
	function dispose() {
		disposed = true
		cancelResize()
		revision++
	}
	return { cells, range, probe, scroll, reset, offset, dispose }
}
