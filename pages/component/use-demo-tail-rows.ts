import { computed, onUnmounted, ref } from 'vue'

export const useDemoTailRows = (initialRows : number) => {
	const rows = ref(initialRows)
	const leaving = ref(false)
	const renderedRows = computed(() => rows.value + (leaving.value ? 1 : 0))
	let releaseTimer : number | null = null

	const add = () => {
		if (!leaving.value && rows.value < 6) rows.value++
	}
	const remove = () => {
		if (leaving.value || rows.value <= 0) return
		leaving.value = true
		rows.value--
	}
	const onResize = (_height : number, duration : number) => {
		if (!leaving.value || releaseTimer != null) return
		releaseTimer = setTimeout(() => {
			leaving.value = false
			releaseTimer = null
		}, duration + 32)
	}
	onUnmounted(() => {
		if (releaseTimer != null) clearTimeout(releaseTimer)
	})
	return { rows, leaving, renderedRows, add, remove, onResize }
}
