import { nextTick, ref, watch, type WatchSource } from 'vue'
import { observeElementSize } from '@/utils/mio/components/measure'
import { layoutWidth } from './size'

/** Web 居中或右对齐时，浏览器有时会把省略号排到窗口外。先按全宽排版，只在越界时留位。 */
export function useClampInset(target: WatchSource<UniElement | null>, layout: WatchSource[]) {
	const inset = ref(false)
	watch(target, (node, _, cleanup) => {
		inset.value = false
		if (!node) return
		let width = -1
		let alive = true

		/** 撤销上一次留位后再读，防止长文换成短文时继续占用字宽。 */
		const check = () => {
			inset.value = false
			nextTick(() => {
				if (!alive) return
				width = layoutWidth(node)
				inset.value = width > 0 && node.scrollWidth > node.offsetWidth
			})
		}

		const unwatch = watch(layout, check, { immediate: true, flush: 'post' })
		// 留位会改变文字的内容区，只观察外层窗口，避免重复触发尺寸通知。
		const stop = node.parentElement && observeElementSize(node.parentElement, () => {
			if (alive && layoutWidth(node) !== width) check()
		})
		cleanup(() => {
			alive = false
			unwatch()
			stop?.()
		})
	}, { flush: 'post' })
	return inset
}
