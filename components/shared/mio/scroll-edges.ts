import { ref } from 'vue'
import { observeElementSize, readElementRect, readRectDimension } from '@/utils/mio/components/measure'

// 原生滚动与 mio-refresh-scroll 共用真实边界，分页预加载的阈值不参与判定。
export function createScrollEdges(initialTop: number = 0) {
	const scrollElement = ref<UniElement | null>(null)
	const contentElement = ref<UniElement | null>(null)
	const atBottom = ref(false)
	let scrollTop = Number.isFinite(initialTop) ? initialTop : 0
	const atTop = ref(scrollTop <= 0)
	let viewportHeight = 0
	let contentHeight: number | null = null
	let measurement = 0
	let scrollRevision = 0
	let disposed = false
	let stopViewport: (() => void) | null = null
	let stopContent: (() => void) | null = null

	// 为小数布局和滚动取整预留 2px 误差。
	function updateBottom() {
		if (viewportHeight > 0 && contentHeight != null) {
			atBottom.value = contentHeight - Math.max(0, scrollTop) - viewportHeight <= 2
		}
	}

	// 旧量测不能覆盖新滚动事件已提供的内容高度。
	async function measureBottom() {
		if (disposed) return
		const id = ++measurement
		const revision = scrollRevision
		const windowEl = scrollElement.value
		const bodyEl = contentElement.value
		const [viewport, content] = await Promise.all([readElementRect(windowEl), readElementRect(bodyEl)])
		if (disposed || id !== measurement || windowEl !== scrollElement.value || bodyEl !== contentElement.value) return
		const height = readRectDimension(viewport, 'height')
		const size = readRectDimension(content, 'height')
		if (height == null || height <= 0) return
		viewportHeight = height
		if (scrollRevision === revision && size != null) contentHeight = size
		updateBottom()
	}

	// 只接收有效的滚动位置及内容高度。
	function onScroll(event: UniScrollEvent) {
		const { scrollTop: nextTop, scrollHeight } = event.detail
		if (disposed || !Number.isFinite(nextTop)) return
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

	// 失效旧列表的在途量测，保留上一次已发布的状态直到新尺寸有效。
	function invalidateBottom() {
		measurement++
		contentHeight = null
	}

	// 监听视口和内容的独立尺寸变化。
	function observeBottom() {
		const viewport = scrollElement.value
		const content = contentElement.value
		if (viewport != null) stopViewport = observeElementSize(viewport, measureBottom)
		if (content != null) stopContent = observeElementSize(content, measureBottom)
		measureBottom()
	}

	// 卸载后停止观察和在途量测。
	function disposeBottom() {
		disposed = true
		stopViewport?.()
		stopContent?.()
	}

	return {
		scrollElement, contentElement, atTop, atBottom, measureBottom, onScroll, markBottom,
		invalidateBottom, observeBottom, disposeBottom
	}
}
