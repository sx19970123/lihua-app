import { onBeforeUnmount, ref } from 'vue'

// Web 事件的 dy 从按下算起，滚动容器从首次移动开始累计下拉距离。
export function useWebPull() {
	const offset = ref<number | null>(null)
	const interrupted = ref(false)
	let viewport: HTMLElement | null = null
	let startY = 0

	// 只取第一次移动。零位移也表示容器已记录起点，取消时要复位。
	function markOrigin(event: TouchEvent) {
		if (event.touches.length === 1) offset.value = event.touches[0].pageY - startY
	}

	// 轻点未发生移动时也要撤销一次性监听。
	function finish() {
		viewport?.removeEventListener('touchmove', markOrigin, { capture: true })
		viewport?.removeEventListener('touchend', finish)
		viewport = null
		offset.value = null
		interrupted.value = false
	}

	// 换源或暂时禁用后，忽略上一轮尚未松开的手势。
	function interrupt() {
		if (viewport != null) interrupted.value = true
	}

	// 只在支持刷新的列表顶部起手时跟踪。
	function start(event: UniTouchEvent) {
		finish()
		const root = event.currentTarget as unknown as HTMLElement
		if (!root?.addEventListener) return
		viewport = root
		startY = event.touches[0].pageY
		root.addEventListener('touchmove', markOrigin, { capture: true, passive: true, once: true })
		root.addEventListener('touchend', finish, { passive: true, once: true })
	}

	onBeforeUnmount(finish)
	return { start, offset, interrupt, interrupted, finish }
}
