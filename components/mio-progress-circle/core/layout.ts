import { computed, ref, watch, type Ref } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { circleMetrics } from './presentation'
import type { MioProgressCircleProps } from '../types'

export function useCircleLayout(props: MioProgressCircleProps, attached: boolean, visible: Readonly<Ref<boolean>>) {
	const root = ref<UniElement | null>(null)
	const shortSide = ref(0)
	const metrics = computed(() => circleMetrics(props, attached ? shortSide.value : null))
	const rootStyle = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const custom = normalizeStyleObject(props.rootStyle)
		if (attached) {
			if (!previous) return custom
			const keys = Object.keys(custom)
			return keys.length === Object.keys(previous).length && keys.every(key => custom[key] === previous[key])
				? previous : custom
		}
		const size = metrics.value.diameter + 'px'
		return { width: size, height: size, ...custom }
	})

	// 观察外壳，内部绝对定位的画布始终不参与布局。无观察器时在窗口改变时补测。
	if (attached) watch([root, visible], ([element, shown], _, cleanup) => {
		if (!element || !shown) return
		let stale = false
		let pending = false
		let again = false
		let retry: ReturnType<typeof setTimeout> | null = null
		async function measure(attempt: number) {
			if (stale) return
			if (pending) {
				again = true
				return
			}
			pending = true
			const box = await readElementRect(element)
			pending = false
			if (stale || root.value !== element || !visible.value) return
			if (validBox(box)) shortSide.value = Math.min(box.width, box.height)
			// 高频上报时先使用最近一次有效结果，一次在途量测只合并出一次补测。
			if (again) {
				again = false
				measure(0)
			} else if (!validBox(box) && attempt < 3) {
				retry = setTimeout(() => measure(attempt + 1), 40 * (attempt + 1))
			}
		}
		function refresh() {
			if (retry != null) clearTimeout(retry)
			measure(0)
		}
		const disconnect = observeElementSize(element, refresh)
		const stop = watch([() => props.rootClass, rootStyle, () => props.size], refresh, { flush: 'post' })
		// #ifdef MP-WEIXIN
		uni.onWindowResize(refresh)
		// #endif
		cleanup(() => {
			stale = true
			if (retry != null) clearTimeout(retry)
			stop()
			disconnect?.()
			// #ifdef MP-WEIXIN
			uni.offWindowResize(refresh)
			// #endif
		})
		refresh()
	}, { flush: 'post' })

	return { root, rootStyle, metrics }
}
