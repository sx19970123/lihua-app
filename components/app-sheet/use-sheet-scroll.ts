import { ref } from 'vue'

export const useSheetScroll = () => {
	const atTop = ref(true)
	const scrollEl = ref<any>(null)
	const contentEl = ref<any>(null)
	const atBottom = ref(false)
	let viewportHeight = 0
	let contentHeight = 0
	let scrollTop = 0

	const updateAtBottom = () => {
		if (viewportHeight <= 0 || contentHeight <= 0) return
		const remaining = contentHeight - scrollTop - viewportHeight
		atBottom.value = remaining <= 2
	}
	const measure = () => {
		scrollEl.value?.getBoundingClientRectAsync().then((rect : any) => {
			viewportHeight = rect?.height ?? 0
			contentEl.value?.getBoundingClientRectAsync().then((content : any) => {
				contentHeight = content?.height ?? 0
				updateAtBottom()
			})
		})
	}
	const onScroll = (event : UniScrollEvent) => {
		atTop.value = event.detail.scrollTop <= 0
		const nextTop = event.detail.scrollTop
		if (viewportHeight <= 0 && nextTop < scrollTop - 2) atBottom.value = false
		scrollTop = nextTop
		contentHeight = event.detail.scrollHeight
		updateAtBottom()
	}
	const onReachBottom = () => {
		atBottom.value = true
	}
	return { atTop, atBottom, scrollEl, contentEl, measure, onScroll, onReachBottom }
}
