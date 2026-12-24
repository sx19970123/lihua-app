import { nextTick, ref } from 'vue'
import { observeElementSize, readElementRect, readRectDimension } from '@/utils/mio/components/measure'

// 原生滚动与 mio-refresh-scroll 共用真实边界，分页预加载的阈值不参与判定。
export function createScrollEdges(initialTop: number = 0, restoreTop?: (top: number) => boolean) {
	const scrollElement = ref<UniElement | null>(null)
	const contentElement = ref<UniElement | null>(null)
	const atBottom = ref(false)
	let scrollTop = Number.isFinite(initialTop) ? initialTop : 0
	const atTop = ref(scrollTop <= 0)
	let viewportHeight = 0
	let contentHeight: number | null = null
	let pendingAnchor = false
	let measurement = 0
	let queued = -1
	let scrollRevision = 0
	let disposed = false
	let stopViewport: (() => void) | null = null
	let stopContent: (() => void) | null = null
	let resizing = false
	let saved: { top: number, bottom: boolean } | null = null

	// 切档时视口可能临时放大，原生列表会自动夹取位置。只记第一次变化前的阅读位置。
	function beginResize() {
		if (disposed || resizing) return
		measurement++
		resizing = true
		if (saved == null) saved = { top: scrollTop, bottom: contentHeight != null && atBottom.value && !atTop.value }
	}

	function endResize() {
		if (!resizing) return
		resizing = false
		// 原生已调整过位置时先同步当前值。否则下一次落到相同档位，Vue 会跳过相同的 scroll-top。
		if (saved != null && saved.top !== scrollTop && scrollTop >= 0) restoreTop?.(scrollTop)
		scheduleBottom()
	}

	function cancelResize() {
		resizing = false
		saved = null
	}

	// 起手时同时核对最后一次滚动事件和节点位置，避免把顶部回弹误判为已归位。
	function isTopSettled() {
		return scrollTop === 0 && (scrollElement.value?.scrollTop ?? 0) === 0
	}

	// 为小数布局和滚动取整预留 2px 误差。
	function updateBottom() {
		if (saved == null && viewportHeight > 0 && contentHeight != null) {
			atBottom.value = contentHeight - Math.max(0, scrollTop) - viewportHeight <= 2
		}
	}

	// 视口和正文同轮变化只量一次。主动重测、换源会立即使排队中或在途的旧量测失效。
	async function readBottom(defer: boolean) {
		if (disposed || resizing || (defer && queued === measurement)) return
		const id = ++measurement
		// 排队期间收到的滚动高度也优先于本次量测。
		const revision = scrollRevision
		if (defer) {
			queued = id
			await nextTick()
			if (disposed || id !== measurement) return
			queued = -1
		}
		const windowEl = scrollElement.value
		const bodyEl = contentElement.value
		const [viewport, content] = await Promise.all([readElementRect(windowEl), readElementRect(bodyEl)])
		if (disposed || id !== measurement || windowEl !== scrollElement.value || bodyEl !== contentElement.value) return
		const height = readRectDimension(viewport, 'height')
		const size = readRectDimension(content, 'height')
		const previous = saved
		saved = null
		if (height == null || height <= 0) return
		viewportHeight = height
		// 换源时锚点可能先于滚动事件落位，随本次尺寸一起读取。
		if (pendingAnchor) {
			pendingAnchor = false
			const top = windowEl?.scrollTop
			if (top != null && Number.isFinite(top)) {
				scrollTop = top
				atTop.value = top <= 0
			}
		}
		if (scrollRevision === revision && size != null) contentHeight = size
		// 仅原先到底的长列表跟随底边。短列表贴头，中部只在被临时视口挤走时复位。
		if (previous != null && previous.top >= 0 && scrollTop >= 0 && size != null && contentHeight != null) {
			const max = Math.max(0, contentHeight - viewportHeight)
			const target = previous.bottom ? max : Math.min(previous.top, max)
			if (scrollTop !== target && restoreTop?.(target)) {
				scrollTop = target
				atTop.value = target === 0
			}
		}
		updateBottom()
	}

	const measureBottom = () => readBottom(false)
	const scheduleBottom = () => readBottom(true)

	// 只接收有效的滚动位置及内容高度。
	function onScroll(event: UniScrollEvent) {
		const { scrollTop: nextTop, scrollHeight } = event.detail
		if (disposed || !Number.isFinite(nextTop)) return
		pendingAnchor = false
		if (viewportHeight <= 0 && nextTop < scrollTop - 2) atBottom.value = false
		scrollTop = nextTop
		atTop.value = nextTop <= 0
		if (Number.isFinite(scrollHeight) && scrollHeight > 0) {
			scrollRevision++
			contentHeight = scrollHeight
		}
		updateBottom()
	}

	// 仅供手动接入的原生列表在确认到底时调用。
	function markBottom() {
		scrollRevision++
		atBottom.value = true
	}

	// 换源时丢弃旧尺寸和位置。null 表示由锚点定位，底边等新尺寸有效再通知。
	function invalidateBottom(target: number | null = 0) {
		cancelResize()
		measurement++
		contentHeight = null
		const previous = scrollTop
		pendingAnchor = target === null
		scrollTop = target != null && Number.isFinite(target) ? target : 0
		atTop.value = scrollTop <= 0
		return previous
	}

	// 监听视口和内容的独立尺寸变化。
	function observeBottom() {
		const viewport = scrollElement.value
		const content = contentElement.value
		if (viewport != null) stopViewport = observeElementSize(viewport, scheduleBottom)
		if (content != null) stopContent = observeElementSize(content, scheduleBottom)
		measureBottom()
	}

	// 卸载后停止观察和在途量测。
	function disposeBottom() {
		disposed = true
		cancelResize()
		stopViewport?.()
		stopContent?.()
	}

	return {
		scrollElement, contentElement, atTop, isTopSettled, atBottom, measureBottom, scheduleBottom, onScroll, markBottom,
		invalidateBottom, observeBottom, disposeBottom, beginResize, endResize, cancelResize
	}
}
