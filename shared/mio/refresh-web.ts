import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { createRefreshRequest } from './refresh-request'
// #ifdef VUE3-VAPOR
import { useVaporPull } from './refresh-vapor'
// #endif

export interface WebPullOptions {
	request: () => ReturnType<typeof createRefreshRequest> | null
	height: () => number
	essential: Readonly<Ref<boolean>>
}

// Web 事件的 dy 从按下算起，滚动容器从首次移动开始累计下拉距离。
export function useWebPull(canPull: Readonly<Ref<boolean>>, options: WebPullOptions) {
	// #ifdef VUE3-VAPOR
	return useVaporPull(canPull, options)
	// #endif
	// #ifndef VUE3-VAPOR
	const offset = ref<number | null>(null)
	const interrupted = ref(false)
	const enabled = computed(() => canPull.value && !interrupted.value)
	// 下拉中保持非受控。取消时从 null 回到 false，通知框架收起位移并清空起点。
	const triggered = computed(() => {
		const request = options.request()
		if (request?.refreshing.value) return true
		return !enabled.value || offset.value != null || (request?.distance.value ?? 0) > 0 ? null : false
	})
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
		if (!canPull.value || options.request()?.refreshing.value || event.touches.length !== 1) return
		const root = event.currentTarget as unknown as HTMLElement
		if (!root?.addEventListener) return
		viewport = root
		startY = event.touches[0].pageY
		root.addEventListener('touchmove', markOrigin, { capture: true, passive: true, once: true })
		root.addEventListener('touchend', finish, { passive: true, once: true })
	}

	watch(canPull, value => {
		if (!value) interrupt()
	})
	onBeforeUnmount(finish)
	function onPulling(event: UniRefresherEvent) {
		if (enabled.value) options.request()?.onPulling(event, offset.value ?? 0)
	}
	const headerStyle = computed(() => ({ height: options.height() + 'px' }))
	return { start, onPulling, interrupt, enabled, triggered, finish, headerStyle, contentStyle: null, custom: false }
	// #endif
}
