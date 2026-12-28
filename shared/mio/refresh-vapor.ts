import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import type { WebPullOptions } from './refresh-web'

const RESTORE_MS = 180

/** Web Vapor 5.41 的滚动节点没有原生下拉事件。只在顶部单指下拉期间接管滚动。 */
export function useVaporPull(canPull: Readonly<Ref<boolean>>, options: WebPullOptions) {
	const dragging = ref(false)
	let root: HTMLElement | null = null
	let x = 0, y = 0, id = 0

	// 切换标签或离开窗口时不一定能收到 touchcancel。
	function visibilityChange() {
		if (root?.ownerDocument?.hidden) finish()
	}

	function finish() {
		if (!root) return
		root.ownerDocument?.removeEventListener('visibilitychange', visibilityChange)
		root.ownerDocument?.defaultView?.removeEventListener('blur', finish)
		root.removeEventListener('touchstart', finish, { capture: true })
		root.removeEventListener('touchmove', move, { capture: true })
		root.removeEventListener('touchend', release, { capture: true })
		root.removeEventListener('touchcancel', finish, { capture: true })
		root = null
		if (dragging.value) options.request()?.resetPull()
		dragging.value = false
	}

	function move(event: TouchEvent) {
		const point = event.touches[0]
		if (!root || root.scrollTop > 0 || !canPull.value || !event.cancelable ||
			event.touches.length !== 1 || point.identifier !== id) return finish()
		const dy = point.pageY - y
		if (!dragging.value) {
			const dx = Math.abs(point.pageX - x)
			if (Math.max(dx, Math.abs(dy)) <= DRAG_SLOP) return
			if (dy <= dx) return finish()
			dragging.value = true
		}
		event.preventDefault()
		options.request()?.pullTo(dy / 2)
	}

	function release(event: TouchEvent) {
		const request = options.request()
		// 第二指可能落在容器外。松手时再次核对剩余触点和程序滚动后的位置。
		if (dragging.value && root && root.scrollTop <= 0 && !event.touches.length &&
			event.changedTouches[0]?.identifier === id && canPull.value &&
			request?.phase.value === 'ready') request.onRefresh()
		finish()
	}

	function start(event: UniTouchEvent) {
		finish()
		if (!canPull.value || options.request()?.refreshing.value || event.touches.length !== 1) return
		const viewport = event.currentTarget as unknown as HTMLElement
		if (!viewport?.addEventListener || viewport.scrollTop > 0) return
		const nearest = (event.target as unknown as Element)?.closest?.('.mio-refresh-scroll, .mio-list-viewport')
		if (nearest && nearest !== viewport) return
		root = viewport
		const point = event.touches[0]
		x = point.pageX
		y = point.pageY
		id = point.identifier
		root.ownerDocument?.addEventListener('visibilitychange', visibilityChange)
		root.ownerDocument?.defaultView?.addEventListener('blur', finish)
		root.addEventListener('touchstart', finish, { capture: true, passive: true })
		root.addEventListener('touchmove', move, { capture: true, passive: false })
		root.addEventListener('touchend', release, { capture: true, passive: true })
		root.addEventListener('touchcancel', finish, { capture: true, passive: true })
	}

	// 刷新头脱离文档流，不占用滚动高度或虚拟列表的回收单元。
	const height = computed(() => {
		const request = options.request()
		return request?.refreshing.value ? options.height() : request?.distance.value ?? 0
	})
	const animate = computed(() => !dragging.value && !options.essential.value)
	const headerStyle = computed(() => ({
		position: 'absolute', top: '0px', left: '0px', overflow: 'hidden', pointerEvents: 'none',
		height: height.value + 'px', transition: animate.value ? 'height ' + RESTORE_MS + 'ms ease-out' : 'none'
	}))
	const contentStyle = computed(() => options.request()?.canRefresh.value ? {
		transform: height.value > 0 ? 'translateY(' + height.value + 'px)' : 'none',
		transition: animate.value ? 'transform ' + RESTORE_MS + 'ms ease-out' : 'none'
	} : null)

	// Vapor 没有 refresherrestore。收起后卸载结果插槽，不清掉下一次下拉。
	watch(() => options.request()?.refreshing.value, (active, _, cleanup) => {
		const request = options.request()
		if (active || request?.phase.value !== 'result') return
		if (!animate.value) return request.resetPull()
		const timer = setTimeout(() => {
			if (request === options.request() && request.phase.value === 'result') request.resetPull()
		}, RESTORE_MS)
		cleanup(() => clearTimeout(timer))
	})
	watch(canPull, enabled => { if (!enabled) finish() }, { flush: 'sync' })
	onBeforeUnmount(finish)
	// 关闭框架刷新，后续基座补齐事件时也只提交一次。
	return {
		start, finish, interrupt: finish, contentStyle, headerStyle, custom: true,
		enabled: ref(false), triggered: ref(false), onPulling: (_event: UniRefresherEvent) => {}
	}
}
