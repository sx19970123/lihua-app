import { ref } from 'vue'
import { observeElementSize, readElementRect, readRectDimension } from '@/utils/mio/components/measure'

// 用滚动事件和容器量测共同判断列表是否到底。
export function createRefreshBottom() {
	const scrollElement = ref<UniElement | null>(null)
	const contentElement = ref<UniElement | null>(null)
	const atBottom = ref(false)
	let viewportHeight = 0
	let contentHeight: number | null = null
	let scrollTop = 0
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
		const [viewport, content] = await Promise.all([
			readElementRect(scrollElement.value), readElementRect(contentElement.value)
		])
		if (disposed || id !== measurement) return
		const height = readRectDimension(viewport, 'height')
		const size = readRectDimension(content, 'height')
		if (height == null || height <= 0 || size == null) return
		viewportHeight = height
		if (scrollRevision === revision) contentHeight = size
		updateBottom()
	}

	// 只接收有效的滚动位置及内容高度。
	function onScroll(event: UniScrollEvent) {
		const { scrollTop: nextTop, scrollHeight } = event.detail
		if (disposed || !Number.isFinite(nextTop)) return
		scrollTop = nextTop
		if (Number.isFinite(scrollHeight) && scrollHeight > 0) {
			scrollRevision++
			contentHeight = scrollHeight
		}
		updateBottom()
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

	return { scrollElement, contentElement, atBottom, measureBottom, onScroll, invalidateBottom, observeBottom, disposeBottom }
}
