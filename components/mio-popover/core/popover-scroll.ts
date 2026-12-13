import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import type { Placement } from './popover-layout'

/** 滚动容器与内部选项共用同一份手势状态，按住期间只记录新的布局结果。 */
export function createPopoverScroll(placement: Ref<Placement | null>) {
	let touchId: number | null = null
	const locked = ref<boolean | null>(null)
	const scrollable = computed(() => locked.value ?? placement.value?.scrollable ?? false)

	/** 首指按下时确定本次手势的滚动权限。 */
	function onTouchStart(event: UniTouchEvent) {
		if (touchId != null || placement.value == null) return
		const touch = event.changedTouches[0] ?? event.touches[0]
		if (touch == null) return
		touchId = touch.identifier
		locked.value = placement.value.scrollable
	}

	/** 解除锁定后立即使用最近一次有效量测。 */
	function reset() {
		touchId = null
		locked.value = null
	}

	/** 其他手指抬起不影响当前手势。 */
	function onTouchEnd(event: UniTouchEvent) {
		if (touchId != null && touchHasEnded(event, touchId)) reset()
	}

	/** 系统取消全部触摸时可能没有变化触点。 */
	function onTouchCancel(event: UniTouchEvent) {
		if (touchId == null) return
		if (event.changedTouches.length === 0 || findTouch(event.changedTouches, touchId) != null) reset()
	}

	return { scrollable, onTouchStart, onTouchEnd, onTouchCancel, reset }
}
