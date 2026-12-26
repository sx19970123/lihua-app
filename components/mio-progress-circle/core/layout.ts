import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { circleMetrics } from './presentation'
import type { MioProgressCircleProps, MioProgressCircleVariant } from '../types'

/** 独立模式的像素外壳可直接限制外径，不为静态圆环增加量测。 */
function pixelLimit(size: string | number | undefined) {
	const value = typeof size === 'string' ? Number(size.trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/)?.[1]) : size
	return value != null && Number.isFinite(value) && value >= 0 ? value : Infinity
}

/** 独立占位与图片量测共用同一份绘制尺寸。 */
export function useCircleLayout(props: MioProgressCircleProps, variant: Readonly<Ref<MioProgressCircleVariant>>,
	attached: Readonly<Ref<boolean>>, visible: Readonly<Ref<boolean>>) {
	const root = shallowRef<UniElement | null>(null)
	// 首次量测未返回时仍可共用视口读数。明确收起后等尺寸恢复再订阅。
	const shortSide = ref<number | null>(null)
	const style = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const custom = normalizeStyleObject(props.rootStyle)
		if (!previous) return custom
		const keys = Object.keys(custom)
		return keys.length === Object.keys(previous).length && keys.every(key => custom[key] === previous[key])
			? previous : custom
	})
	const available = computed(() => {
		const box = style.value
		return Math.min(pixelLimit(box.width), pixelLimit(box.height),
			pixelLimit(box.maxWidth ?? box['max-width']), pixelLimit(box.maxHeight ?? box['max-height']))
	})
	const metrics = computed(() => circleMetrics({
		variant: variant.value, size: props.size, strokeWidth: props.strokeWidth, thickness: props.thickness
	}, attached.value ? shortSide.value ?? 0 : null, attached.value ? undefined : available.value))
	const collapsed = computed(() => attached.value ? shortSide.value === 0 : metrics.value.diameter === 0)
	const rootStyle = computed(() => {
		if (attached.value) return style.value
		const size = metrics.value.diameter + 'px'
		return { width: size, height: size, ...style.value }
	})

	let request: { node: UniElement, result: ReturnType<typeof readElementRect> } | undefined
	/** 同一轮尺寸和视口检查共享读数，下一次微任务后允许重新量测。 */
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
			shortSide.value = null
			return
		}
		if (!element || !shown) return
		let stale = false
		let pending = false
		let again = false
		let retry: ReturnType<typeof setTimeout> | null = null
		/** 保留最近一次有效尺寸，合并未返回期间的更新请求。 */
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
		/** 主动量测替换尚未执行的补测。 */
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

	return { root, rootStyle, metrics, measure, collapsed }
}
