import { computed, getCurrentInstance, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { useRenderTick } from '@/utils/mio/components/render-tick'
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'
import { readPageViewport } from '@/utils/mio/components/page-viewport'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { pageIndex } from './window'
import type { MioSwiperProps } from '../types'

/** 宽高只从裁切窗口读取，不查询参与变换的页或图片。 */
export function useSwiperLayout(props: MioSwiperProps, hidden: Readonly<Ref<boolean>>) {
	const nextTick = useRenderTick()
	const owner = getCurrentInstance()?.proxy
	const track = shallowRef<UniElement | null>(null)
	function windowHeight() {
		try { return Math.max(0, pageIndex(readPageViewport(owner?.$page as UniPage | null).height, 0)) }
		catch { return 0 }
	}
	const viewport = ref(props.fullscreen ? windowHeight() : 0)
	const size = shallowRef({ width: 0, height: 0 })
	const rootStyle = computed(() => ({
		...normalizeStyleObject(props.rootStyle),
		height: props.fullscreen ? viewport.value + 'px' : props.height === '100%' ? '100%'
			: Math.max(0, pageIndex(props.height, 0)) + 'px'
	}))
	let ticket = 0
	let retry: ReturnType<typeof setTimeout> | undefined
	let disposed = false

	/** 失效读数不能覆盖旋转、重排或重新显示后的布局。首次未得到布局再补测一次。 */
	async function measure(again: boolean) {
		const element = track.value
		if (disposed || hidden.value || !element) return
		const id = ++ticket
		clearTimeout(retry)
		if (props.fullscreen) viewport.value = windowHeight()
		await nextTick()
		if (disposed || id !== ticket) return
		const rect = await readElementRect(element)
		if (disposed || id !== ticket || element !== track.value || hidden.value) return
		const width = rect?.width ?? 0, height = rect?.height ?? 0
		if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
			if (again) retry = setTimeout(() => measure(false), 48)
			else if (size.value.width) size.value = { width: 0, height: 0 }
			return
		}
		if (size.value.width !== width || size.value.height !== height) size.value = { width, height }
	}

	/** 合并宿主布局和显式刷新，等待新高度写入后测量。 */
	function refresh() { measure(true) }

	watch([track, hidden], ([element, parked], _, cleanup) => {
		if (!element || parked) return
		const disconnect = observeElementSize(element, refresh)
		cleanup(() => {
			ticket++
			clearTimeout(retry)
			disconnect?.()
		})
		refresh()
	}, { flush: 'post' })
	watch([() => props.fullscreen, () => props.height, () => props.rootClass, () => props.rootStyle], refresh, { flush: 'post' })
	onBeforeUnmount(() => { disposed = true })
	return { track, size, rootStyle, refresh }
}
