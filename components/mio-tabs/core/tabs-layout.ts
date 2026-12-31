import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'
import { readRectDimension } from '@/utils/mio/components/measure'
import { useMeasuredRootStyle } from '@/utils/mio/components/style'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
import { MIO_GAP_MD, MIO_HIT_SIZE } from '@/utils/mio/tokens'
import type { MioTabsProps } from '../types'

export const TAB_FADE_WIDTH = 20
const ITEM_PADDING = MIO_GAP_MD * 2
export type TabCell = { center: number, width: number }

// 居中后给两侧渐隐留出空间，极窄窗口至少留一字。插槽自行决定布局。
function labelLimit(width: number) {
	return width > 0 ? Math.max(MIO_HIT_SIZE, Math.floor(width - 2 * TAB_FADE_WIDTH)) - ITEM_PADDING : undefined
}

export function useTabsLayout(props: MioTabsProps, hidden: Readonly<Ref<boolean>>) {
	const instance = getCurrentInstance()
	const resolvedRootStyle = useMeasuredRootStyle(props)
	const viewport = ref<UniElement | null>(null)
	const itemElements = ref<UniElement[]>([])
	const width = ref(0)
	const total = ref(0)
	const cells = shallowRef(new Map<string, TabCell>())
	const labelWidth = computed(() => labelLimit(width.value))
	const trackStyle = computed(() => {
		if (total.value <= 0) return ''
		const inset = props.centered ? Math.max(0, (width.value - total.value) / 2) : 0
		return 'width:' + total.value + 'px;margin-left:' + inset + 'px;'
	})

	let generation = 0
	let queued = false
	let disposed = false
	let retry: ReturnType<typeof setTimeout> | undefined
	function invalidate() {
		generation++
		clearTimeout(retry)
	}

	// selectAll 返回展示顺序。v-for 的 ref 数组只用于观察尺寸，不用它给标签配坐标。
	function commit(rows: unknown[], keys: string[]) {
		const measured = readRectDimension(rows?.[0], 'width')
		const rects = rows?.[1]
		if (!measured || !Array.isArray(rects) || rects.length !== keys.length) return false
		const previousLimit = labelWidth.value
		const next = new Map<string, TabCell>()
		let x = 0
		let widest = 0
		for (let i = 0; i < rects.length; i++) {
			const w = readRectDimension(rects[i], 'width')
			if (!w) return false
			next.set(keys[i], { center: x + w / 2, width: w })
			widest = Math.max(widest, w)
			x += w
		}
		width.value = measured
		// 只在标题可能被截断或重新展开时补测。微信没有尺寸观察器，也要等新上限生效。
		const limit = labelWidth.value
		if (!instance?.slots.item && limit != null && previousLimit !== limit &&
			widest >= Math.min(previousLimit ?? limit, limit) + ITEM_PADDING - 1) {
			measure()
			return true
		}
		total.value = x
		cells.value = next
		return true
	}

	// 同一轮输入只查一次。查询期间换项、离页或卸载都使旧结果失效。
	function measure(again = true) {
		invalidate()
		if (queued || disposed || hidden.value || !props.options.length) return
		queued = true
		nextTick(() => {
			queued = false
			let owner = instance?.proxy
			if (disposed || hidden.value || !props.options.length || !owner) return
			const id = generation
			const keys = props.options.map(item => item.value)
			function finish(rows: unknown[]) {
				if (id !== generation || disposed || hidden.value) return
				if (!commit(rows, keys) && again) retry = setTimeout(() => measure(false), 48)
			}
			try {
				// #ifdef MP-WEIXIN
				owner = weixinScope(owner)
				// #endif
				const query = uni.createSelectorQuery().in(owner)
				query.select('.mio-tabs-window').boundingClientRect()
				query.selectAll('.mio-tabs-item').boundingClientRect()
				query.exec(finish)
			} catch {
				finish([])
			}
		})
	}
	function refresh() { measure() }

	watch(() => props.options.map(({ value, label, disabled }) => ({ value, label, disabled })), (items, old) => {
		const changed = items.length !== old.length || items.some((item, i) =>
			item.value !== old[i].value || item.label !== old[i].label)
		if (changed) {
			cells.value = new Map()
			if (!items.length) total.value = 0
		}
		if (changed || items.some((item, i) => item.disabled !== old[i].disabled)) refresh()
	})
	watch([() => props.rootClass, resolvedRootStyle], refresh)
	watch(hidden, parked => { if (parked) invalidate(); else refresh() })
	// #ifdef APP || WEB
	// 一个实例共用一次观察回调。标题同时变宽时只发起一批查询。
	watch([viewport, () => itemElements.value.slice(), hidden], ([window, items, parked], _, cleanup) => {
		if (!window || parked) return
		let observer: UniResizeObserver | undefined
		try {
			observer = new UniResizeObserver(refresh)
			observer.observe(window)
			for (const item of items) observer.observe(item)
			cleanup(() => observer?.disconnect())
		} catch {
			observer?.disconnect()
		}
	}, { flush: 'post' })
	// #endif
	onMounted(refresh)
	onBeforeUnmount(() => { disposed = true; invalidate() })
	return { resolvedRootStyle, viewport, itemElements, width, total, cells, labelWidth, trackStyle, refresh }
}
