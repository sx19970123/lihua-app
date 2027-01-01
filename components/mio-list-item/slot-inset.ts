import { ref, watch, type ShallowRef } from 'vue'
import { MIO_GAP_LG, MIO_GAP_MD, MIO_ICON_XL } from '@/utils/mio/tokens'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
// #ifndef MP-WEIXIN
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'
// #endif

/** 只为需要自动缩进的自定义前缀读取宽度。普通图标和显式缩进不量测。 */
export function useSlotInset(icon: ShallowRef<UniElement | null>, enabled: () => boolean) {
	const inset = ref(MIO_GAP_LG + MIO_ICON_XL + MIO_GAP_MD)
	// #ifdef MP-WEIXIN
	const owner = getCurrentInstance()?.proxy
	// #endif
	watch(enabled, (active, _, cleanup) => {
		if (!active) return
		let stopped = false
		let disconnect: (() => void) | null = null
		cleanup(() => {
			stopped = true
			disconnect?.()
		})
		function update(width?: number) {
			if (!stopped && width != null && width > 0) inset.value = MIO_GAP_LG + width + MIO_GAP_MD
		}
		// #ifdef MP-WEIXIN
		if (owner && uni.createSelectorQuery) {
			const query = uni.createSelectorQuery().in(weixinScope(owner))
			query.select('.mio-list-item-icon').boundingClientRect()
			query.exec(results => update(results[0]?.width))
		}
		// #endif
		// #ifndef MP-WEIXIN
		if (icon.value) {
			disconnect = observeElementSize(icon.value, entries => update(entries?.[0]?.contentRect.width))
			if (!disconnect) void readElementRect(icon.value).then(box => update(box?.width))
		}
		// #endif
	}, { flush: 'post' })
	return inset
}
