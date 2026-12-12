import { computed, watch } from 'vue'
import type { Ref } from 'vue'
// @mio:standard
// #ifdef APP-ANDROID
import {bindTabEdgeFade, clearTabEdgeFade} from '@/uni_modules/mio-native-edge-fade'
// #endif
// #ifdef APP-IOS
import {setTabViewportFade} from '@/uni_modules/mio-native-edge-fade'
// #endif
// @mio:end

const TAB_FADE_WIDTH = 28

// 只在可继续滚动的一侧显示渐隐。宿主切换时释放旧遮罩。
export function createTabsEdge(
	props: { edgeFade?: boolean }, viewport: Ref<UniElement | null>, trackElement: Ref<UniElement | null>,
	width: Ref<number>, total: Ref<number>, actual: Ref<number>
) {
	// @mio:standard
	// #ifdef APP-ANDROID
	watch([viewport, trackElement, () => props.edgeFade], ([window, track, enabled], _, cleanup) => {
		if (!enabled || !window || !track) return
		let timer: ReturnType<typeof setTimeout> | null = null
		let handle = 0
		let attempts = 0
		// 原生节点可能比模板引用晚就绪，限次重试。
		function attach() {
			timer = null
			if (!window || !track) return
			handle = bindTabEdgeFade(window, window, track, TAB_FADE_WIDTH)
			if (handle <= 0 && ++attempts < 4) timer = setTimeout(attach, 32)
		}
		attach()
		cleanup(() => {
			if (timer != null) clearTimeout(timer)
			if (handle > 0) clearTabEdgeFade(handle)
		})
	}, { flush: 'post' })
	// #endif
	// @mio:end
	// 蒙版始终贴住可视窗口，只有仍可滚动的一侧才渐隐。
	const maxBand = computed(() => props.edgeFade ? Math.min(TAB_FADE_WIDTH, width.value / 2) : 0)
	const overflow = computed(() => Math.max(0, total.value - width.value))
	const leftBand = computed(() => Math.min(maxBand.value, overflow.value, Math.max(0, actual.value)))
	const rightBand = computed(() => Math.min(maxBand.value, overflow.value, Math.max(0, overflow.value - actual.value)))
	// @mio:standard
	// #ifdef APP-IOS
	watch([viewport, leftBand, rightBand, width], ([window,left,right,w]) => {
		if (window) setTabViewportFade(window, w > 0 ? left / w : 0, w > 0 ? right / w : 0)
	}, {flush:'post'})
	// #endif
	// @mio:end
	return computed(() => {
		// #ifdef APP-IOS
		return ''
		// #endif
		// #ifdef APP-ANDROID
		return ''
		// #endif
		// #ifndef APP-IOS
		// #ifndef APP-ANDROID
		const left = leftBand.value
		const right = rightBand.value
		if (left === 0 && right === 0) return ''
		const start = left > 0 ? 'transparent 0%, black ' + left + 'px' : 'black 0%'
		const end = right > 0 ? 'black calc(100% - ' + right + 'px), transparent 100%' : 'black 100%'
		const mask = 'linear-gradient(to right,' + start + ',' + end + ')'
		return '-webkit-mask-image:' + mask + ';mask-image:' + mask + ';'
		// #endif
		// #endif
	})
}
