import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { circleMetrics } from './presentation'
import type { MioProgressCircleProps } from '../types'

export function useCircleLayout(props: MioProgressCircleProps, attached: Readonly<Ref<boolean>>, visible: Readonly<Ref<boolean>>) {
	const root = shallowRef<UniElement | null>(null)
	const shortSide = ref(0)
	const metrics = computed(() => circleMetrics(props, attached.value ? shortSide.value : null))
	const rootStyle = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const custom = normalizeStyleObject(props.rootStyle)
		if (attached.value) {
			if (!previous) return custom
			const keys = Object.keys(custom)
			return keys.length === Object.keys(previous).length && keys.every(key => custom[key] === previous[key])
				? previous : custom
		}
		const size = metrics.value.diameter + 'px'
		return { width: size, height: size, ...custom }
	})

	// 同一轮挂载的尺寸和视口检查共用一次量测。新的布局可重新读取，不复用上一轮的坐标。
	let request: { node: UniElement, result: ReturnType<typeof readElementRect> } | undefined
	function measure() {
		const node = root.value
		if (!node || !visible.value) return Promise.resolve(null)
		if (request?.node === node) return request.result
		const result = readElementRect(node)
		request = { node, result }
		Promise.resolve().then(() => { request = undefined })
		return result
	}

	// 只观察宿主，内部绝对定位的图层不参与量测。
	watch([root, visible, attached], ([element, shown, wrapped], _, cleanup) => {
		if (!wrapped) {
			shortSide.value = 0
			return
		}
		if (!element || !shown) return
		let stale = false
		let pending = false
		let again = false
		let retry: ReturnType<typeof setTimeout> | null = null
		async function resize(attempt: number) {
			if (stale) return
			if (pending) {
				again = true
				return
			}
			pending = true
			const box = await measure()
			pending = false
			if (stale || root.value !== element || !visible.value) return
			// 明确收起的图片没有可见面积，停止循环。暂时读不到布局则保留上一轮尺寸。
			const valid = validBox(box)
			if (box?.width === 0 || box?.height === 0) shortSide.value = 0
			else if (valid) shortSide.value = Math.min(box.width, box.height)
			// 高频上报时先使用最近一次有效结果，一次在途量测只合并出一次补测。
			if (again) {
				again = false
				resize(0)
			} else if (!valid && attempt < 3) {
				retry = setTimeout(() => resize(attempt + 1), 40 * (attempt + 1))
			}
		}
		function refresh() {
			if (retry != null) clearTimeout(retry)
			resize(0)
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

	return { root, rootStyle, metrics, measure }
}
