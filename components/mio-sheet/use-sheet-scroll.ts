import { onUnmounted, ref } from 'vue'
import { readElementRect } from '@/utils/mio/components/measure'

export const useSheetScroll = () => {
	const atTop = ref(true)
	const scrollEl = ref<UniElement | null>(null)
	const contentEl = ref<UniElement | null>(null)
	const atBottom = ref(false)
	let viewportHeight = 0
	let contentHeight = 0
	let scrollTop = 0

	const updateAtBottom = () => {
		if (viewportHeight <= 0 || contentHeight <= 0) return
		const remaining = contentHeight - scrollTop - viewportHeight
		atBottom.value = remaining <= 2
	}
	let measureId = 0
	let scrollRevision = 0
	const measure = async () => {
		const viewport = scrollEl.value
		const content = contentEl.value
		const id = ++measureId
		const revision = scrollRevision
		const [viewportRect, contentRect] = await Promise.all([readElementRect(viewport), readElementRect(content)])
		if (id !== measureId || viewport !== scrollEl.value || content !== contentEl.value) return
		const viewportSize = viewportRect?.height ?? 0
		const contentSize = contentRect?.height ?? 0
		if (Number.isFinite(viewportSize) && viewportSize > 0) viewportHeight = viewportSize
		if (revision === scrollRevision && Number.isFinite(contentSize) && contentSize > 0) {
			contentHeight = contentSize
		}
		updateAtBottom()
	}
	onUnmounted(() => { measureId++ })

	const onScroll = (event : UniScrollEvent) => {
		const nextTop = event.detail.scrollTop
		if (!Number.isFinite(nextTop)) return
		scrollRevision++
		atTop.value = nextTop <= 0
		if (viewportHeight <= 0 && nextTop < scrollTop - 2) atBottom.value = false
		scrollTop = nextTop
		if (Number.isFinite(event.detail.scrollHeight)) contentHeight = event.detail.scrollHeight
		updateAtBottom()
	}
	const onReachBottom = () => {
		scrollRevision++
		atBottom.value = true
	}
	return { atTop, atBottom, scrollEl, contentEl, measure, onScroll, onReachBottom }
}
