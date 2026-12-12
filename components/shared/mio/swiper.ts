import { computed, nextTick, ref, watch } from 'vue'

/** 通用轮播和日历主网格共用的翻页时长。 */
export const MIO_SWIPER_DURATION_MS = 260

export interface PageWindow {
	index: number
	current: number
	pages: number[]
	circular: boolean
}

/** 将非法页码回退到有效整数。 */
export function pageIndex(value: number | undefined, fallback: number) {
	return value != null && Number.isSafeInteger(Math.trunc(value)) ? Math.trunc(value) : fallback
}

/** 普通翻页只替换远端的一页。边界改为顺序排列，让内置轮播挡住继续向外的手势。 */
export function pageWindow(value: number, min: number, max: number, previous?: PageWindow): PageWindow {
	const index = Math.max(min, Math.min(max, value))
	const count = max - min + 1
	if (count <= 3 || index === min || index === max) {
		const first = count <= 3 || index === min ? min : max - 2
		return {
			index, current: index - first, circular: false,
			pages: Array.from({ length: Math.min(count, 3) }, (_, i) => first + i)
		}
	}
	const known = previous?.pages.indexOf(index) ?? -1
	const current = known >= 0 ? known : 1
	const pages = [index, index, index]
	pages[(current + 2) % 3] = index - 1
	pages[(current + 1) % 3] = index + 1
	return { index, current, pages, circular: true }
}

interface SwiperInput {
	modelValue?: number
	min: number
	max: number
	swipeable: boolean
}

/** 轮播和需要直接渲染作用域插槽的网格共用翻页状态。 */
export function useSwiper(input: () => SwiperInput, update: (value: number) => void) {
	const settings = computed(input)
	const first = computed(() => pageIndex(settings.value.min, 0))
	const last = computed(() => Math.max(first.value, pageIndex(settings.value.max, first.value)))
	const enabled = computed(() => settings.value.swipeable)
	const frame = ref(pageWindow(pageIndex(settings.value.modelValue, first.value), first.value, last.value))
	const generation = ref(0)
	// 微信用列表键替换整个实例，失效手势按实例编号拦截。
	const instances = computed(() => [generation.value])
	const pages = computed(() => enabled.value ? frame.value.pages : [frame.value.index])
	const current = computed(() => enabled.value ? frame.value.current : 0)
	const circular = computed(() => enabled.value && frame.value.circular)
	let touching = false

	/** 相邻翻页沿用原物理位置，跨页跳转或边界重排时重建轮播。 */
	function locate(value: number) {
		const old = frame.value
		const next = pageWindow(value, first.value, last.value, old)
		if (old.pages[next.current] !== next.index || old.pages.length !== next.pages.length) generation.value++
		frame.value = next
		touching = false
	}

	watch([() => settings.value.modelValue, first, last, enabled], () => {
		locate(pageIndex(settings.value.modelValue, frame.value.index))
	})

	/** 部分端未附带 source，用触摸开始作为手势来源。 */
	function begin() { touching = true }
	/** 取消手势后忽略程序定位的回调。 */
	function cancel() { touching = false }

	/** 把物理位置还原为页号，父级拒绝更新时重置滑动位置。 */
	function change(event: UniSwiperChangeEvent, id: number) {
		const { current, source } = event.detail
		if (id !== generation.value || !enabled.value || (!touching && source !== 'touch')) return
		touching = false
		const next = frame.value.pages[current]
		if (next == null || next === frame.value.index) return
		locate(next)
		update(next)
		nextTick(() => {
			const model = settings.value.modelValue
			if (frame.value.index !== next || model == null) return
			const value = Math.max(first.value, Math.min(last.value, pageIndex(model, first.value)))
			if (value !== next) locate(value)
		})
	}
	return { instances, frame, pages, current, circular, begin, cancel, change }
}
