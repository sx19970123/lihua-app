import { computed, ref, watch } from 'vue'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
// #endif
import type { ComputedRef, Ref } from 'vue'
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'

/** 仅横排根菜单需要实测换行宽度。子面板沿用宿主已经计算好的内容宽度。 */
export function useMenuWidth(list: Ref<UniElement | null>, known?: ComputedRef<number>) {
	const measured = ref(0)
	const width = computed(() => known?.value ?? measured.value)
	const revision = ref(0)
	// #ifdef MP-WEIXIN
	// 比列表宽一点，容器变宽和变窄都会改变交叠比例，节点自身不占排版空间。
	const probeWidth = computed(() => measured.value + 2)
	// #endif

	/** 窗口与节点的尺寸通知合并到同一轮布局之后。 */
	function refresh() {
		revision.value++
	}

	/** 只接受当前节点最后一次读数，微信在布局属性更新后补测。 */
	function observe(horizontal: ComputedRef<boolean>, style: ComputedRef<object>,
		interactive: ComputedRef<boolean>, limit?: Readonly<Ref<number | null>>) {
		if (known != null) return
		// #ifdef MP-WEIXIN
		const owner = getCurrentInstance()?.proxy
		if (limit == null && owner != null) watch([list, horizontal, measured], ([element, needed, size], _, cleanup) => {
			if (!needed || element == null) return
			// 仅独立菜单需要观察外层伸缩。跨过半像素阈值或从隐藏恢复时再读真实宽度。
			const span = probeWidth.value
			const thresholds = size > 0.5 ? [0, (size - 0.5) / span, (size + 0.5) / span] : [0]
			try {
				const observer = uni.createIntersectionObserver(owner, { initialRatio: size / span, thresholds })
				cleanup(() => observer.disconnect())
				observer.relativeTo('.mio-menu-list').observe('.mio-menu-width-probe', entry => {
					if (entry.intersectionRatio > 0 && measured.value === size) refresh()
				})
			} catch {
				// 不支持相交监听时仍可随窗口变化和菜单自身布局变化重测。
			}
		}, { immediate: true, flush: 'post' })
		// #endif
		// #ifndef MP-WEIXIN
		// 换行本身不重建观察器，避免初始通知反复触发量测。
		watch([list, horizontal], ([element, needed], _, cleanup) => {
			if (!needed || element == null) return
			// 揭示动画只改变高度。按通知中的原始宽度去重，避免 Web 取整或缩放造成重复读数。
			let observedWidth: number | undefined
			const stop = observeElementSize(element, entries => {
				const size = entries?.[0]?.contentRect.width
				if (size == null || size !== (observedWidth ?? measured.value)) refresh()
				observedWidth = size
			})
			if (stop != null) cleanup(stop)
		}, { immediate: true, flush: 'post' })
		// #endif

		watch([list, horizontal, style, interactive, () => limit?.value, revision], ([element, needed], _, cleanup) => {
			if (!needed || element == null) return
			// #ifdef WEB
			// 布局宽度不受祖先元素入场缩放影响，触摸命中仍按实际视觉矩形计算。
			const layoutWidth = element.offsetWidth
			if (layoutWidth > 0) {
				measured.value = layoutWidth
				return
			}
			// #endif
			let stale = false
			let retry: ReturnType<typeof setTimeout> | null = null
			cleanup(() => {
				stale = true
				if (retry != null) clearTimeout(retry)
			})
			/** 首次布局没有就绪时只补测一次，长时间隐藏交给可见性通知。 */
			async function measure() {
				const box = await readElementRect(element)
				if (stale) return
				if (box != null && Number.isFinite(box.width) && box.width > 0) measured.value = box.width
				else if (retry == null) retry = setTimeout(measure, 32)
			}
			void measure()
		}, { immediate: true, flush: 'post' })
	}

	return { width, observe, refresh,
		// #ifdef MP-WEIXIN
		probeWidth
		// #endif
	}
}
