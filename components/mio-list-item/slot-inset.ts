import { ref, watch, type ShallowRef } from 'vue'
import { MIO_GAP_LG, MIO_GAP_MD, MIO_ICON_XL } from '@/utils/mio/tokens'
// #ifdef MP-WEIXIN
import { computed, getCurrentInstance, onMounted } from 'vue'
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
// #ifndef MP-WEIXIN
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'
// #endif

/** 只为需要自动缩进的自定义前缀读取宽度。普通图标和显式缩进不量测。 */
export function useSlotInset(icon: ShallowRef<UniElement | null>, enabled: () => boolean,
	position?: () => number | readonly unknown[] | undefined) {
	const inset = ref(MIO_GAP_LG + MIO_ICON_XL + MIO_GAP_MD)
	// #ifdef MP-WEIXIN
	const owner = getCurrentInstance()?.proxy
	const mounted = position ? ref(false) : null
	if (mounted) onMounted(() => { mounted.value = true })
	// 追加其他项时窗口数组会重建，原位置、数据源、行键和对象均未变则保留测量结果。
	const identity = position ? computed<number | readonly unknown[] | undefined>(previous => {
		const next = position()
		if (Array.isArray(next) && Array.isArray(previous) && next.every((part, i) => Object.is(part, previous[i]))) return previous
		return next
	}) : null
	// #endif
	/** 虚拟行初次渲染已有下标。微信等投影就绪，其余端等图标节点挂载。 */
	function measurementTarget() {
		if (!enabled()) return null
		// #ifdef MP-WEIXIN
		return mounted?.value === false ? null : identity?.value ?? 0
		// #endif
		// #ifndef MP-WEIXIN
		return icon.value
		// #endif
	}
	watch(measurementTarget, (active, _, cleanup) => {
		if (active == null) return
		let stopped = false
		/** 只接受当前图标的有效宽度。 */
		function update(width?: number) {
			if (!stopped && width != null && Number.isFinite(width) && width > 0) inset.value = MIO_GAP_LG + width + MIO_GAP_MD
		}
		// #ifdef MP-WEIXIN
		cleanup(() => { stopped = true })
		if (!owner || !uni.createSelectorQuery) return
		try {
			const query = uni.createSelectorQuery()?.in(weixinScope(owner))
			const target = query?.select('.mio-list-item-icon')
			if (!target) return
			target.boundingClientRect()
			query.exec(results => update(results?.[0]?.width))
		} catch { /* 视图层尚未就绪时沿用默认或最近一次有效缩进。 */ }
		// #endif
		// #ifndef MP-WEIXIN
		const disconnect = observeElementSize(active, entries => update(entries?.[0]?.contentRect.width))
		cleanup(() => {
			stopped = true
			disconnect?.()
		})
		if (!disconnect) void readElementRect(active).then(box => update(box?.width))
		// #endif
	}, { flush: 'post' })
	return inset
}
