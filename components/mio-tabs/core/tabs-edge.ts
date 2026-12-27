import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { TabsEdgeFade } from '../types'
import { TAB_FADE_WIDTH } from './tabs-layout'
// #ifdef APP-ANDROID
import {bindTabEdgeFade, clearTabEdgeFade} from '@/uni_modules/mio-native-edge-fade'
// #endif
// #ifdef APP-IOS
import {setTabViewportFade} from '@/uni_modules/mio-native-edge-fade'
// #endif

// #ifndef APP-IOS || APP-ANDROID
// 外侧五分之一只露背景，余下四段平滑渐显。靠近首尾时等比收窄。
const EDGE_ALPHA = [0, 0, 0.15625, 0.5, 0.84375, 1]

// 两侧从窗口边缘向内取样，中间区域保持完全可见。
function edgeStops(band: number, right: boolean) {
	if (band <= 0) return right ? 'black 100%' : 'black 0%'
	const stops = EDGE_ALPHA.map((alpha, index) => {
		const offset = band * index / (EDGE_ALPHA.length - 1)
		const at = right ? 'calc(100% - ' + offset + 'px)' : offset + 'px'
		return 'rgba(0,0,0,' + alpha + ') ' + at
	})
	return (right ? stops.reverse() : stops).join(',')
}
// #endif

// 只在可继续滚动的一侧显示渐隐。宿主切换时释放旧遮罩。
export function createTabsEdge(
	edgeFade: Readonly<Ref<TabsEdgeFade>>, viewport: Ref<UniElement | null>, trackElement: Ref<UniElement | null>,
	width: Ref<number>, total: Ref<number>, actual: Ref<number>
) {
	// #ifdef APP-ANDROID
	watch([viewport, trackElement, edgeFade], ([window, track, enabled], _, cleanup) => {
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
	// 蒙版始终贴住可视窗口，只有仍可滚动的一侧才渐隐。
	const maxBand = computed(() => edgeFade.value ? Math.min(TAB_FADE_WIDTH, width.value / 2) : 0)
	const overflow = computed(() => Math.max(0, total.value - width.value))
	const leftBand = computed(() => Math.min(maxBand.value, overflow.value, Math.max(0, actual.value)))
	const rightBand = computed(() => Math.min(maxBand.value, overflow.value, Math.max(0, overflow.value - actual.value)))
	// #ifdef APP-IOS
	watch([viewport, leftBand, rightBand, width], ([window,left,right,w]) => {
		if (window) setTabViewportFade(window, w > 0 ? left / w : 0, w > 0 ? right / w : 0)
	}, {flush:'post'})
	// #endif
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
		const mask = 'linear-gradient(to right,' + edgeStops(left, false) + ',' + edgeStops(right, true) + ')'
		const style = '-webkit-mask-image:' + mask + ';mask-image:' + mask + ';'
		// #ifdef WEB
		if (edgeFade.value === 'blur') {
			return style + '--mio-tabs-left:' + left + 'px;--mio-tabs-right:' + right + 'px;'
		}
		// #endif
		return style
		// #endif
		// #endif
	})
}
