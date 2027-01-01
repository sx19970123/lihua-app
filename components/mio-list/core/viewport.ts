import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { createRefreshRequest } from '@/shared/mio/refresh-request'
import { REFRESH_HEADER_HEIGHT, REFRESH_THRESHOLD, useRefreshFeedback } from '@/shared/mio/refresh-feedback'
import type { MioListKey, MioListProps } from '../types'
import { listKey, type ListRow } from './rows'
// #ifdef WEB
import { useWebPull } from '@/shared/mio/refresh-web'
import { createWebJump } from './web'
// #endif
// #ifdef MP-WEIXIN
import { useWeixinWindow } from './weixin'
// #endif

let sequence = 0

/** 像素滚动位置始终为非负有限数。 */
function pixels(value: number | undefined, fallback = 0) {
	return value != null && Number.isFinite(value) ? Math.max(0, value) : fallback
}

/** 虚拟列表共用刷新和分页请求，滚动、回收由各端的单个视口负责。 */
export function useListViewport<T>(props: MioListProps<T>, active: ComputedRef<boolean>, rows: ComputedRef<ListRow<T>[]>,
	surface: ComputedRef<Record<string, string | number>>) {
	const prefix = 'mio-list-' + ++sequence + '-'
	const viewport = shallowRef<UniElement | null>(null)
	const scrollTop = ref(pixels(props.scrollTop))
	const anchor = ref('')
	const threshold = computed(() => pixels(props.lowerThreshold, 50))
	const request = shallowRef<ReturnType<typeof createRefreshRequest> | null>(null)
	const { onReady, readHeader, essential } = useRefreshFeedback(() => request.value)
	const refreshing = computed(() => request.value?.refreshing.value ?? false)
	const canRefresh = computed(() => request.value?.canRefresh.value ?? false)
	const canPull = computed(() => request.value?.canPull.value ?? false)
	const canLoad = computed(() => request.value?.canLoad.value ?? false)
	const status = computed(() => request.value?.footerStatus.value ?? 'idle')
	let current = 0
	let revision = 0
	// #ifdef WEB
	const web = createWebJump()
	const pull = useWebPull(canPull, { request: () => request.value, height: () => REFRESH_HEADER_HEIGHT, essential })
	const { enabled: refreshEnabled, triggered } = pull
	const nativeHeader = computed(() => canRefresh.value && !pull.custom)
	// #endif
	// #ifndef WEB
	const refreshEnabled = canPull
	const nativeHeader = canRefresh
	const triggered = refreshing
	// #endif
	// #ifdef MP-WEIXIN
	// 原始样式标识一次属性更新，只有归一化后的布局变化才需要重测窗口。
	const layout = computed(() => [surface.value, props.rootClass, props.title, props.footer, canLoad.value])
	const controls = computed(() => ({
		layout: layout.value, style: props.rootStyle, top: scrollTop.value, threshold: threshold.value, status: status.value
	}))
	const mp = useWeixinWindow(getCurrentInstance()?.proxy ?? null, active, rows, prefix, setTop, controls)
	const cells = mp.cells
	const range = mp.range
	const probe = mp.probe
	// #endif
	// #ifndef MP-WEIXIN
	const cells = rows
	// #endif

	/** 停止尚未提交的定位，避免用户拖动后跳回。 */
	function interrupt() {
		revision++
		// #ifdef WEB
		web.cancel()
		// #endif
	}

	/** 手指接管时撤销尚未完成的远距离定位。 */
	function begin(event: UniTouchEvent) {
		interrupt()
		// #ifdef WEB
		if (current <= 0 && event.touches.length === 1) pull.start(event)
		// #endif
	}

	/** 系统取消只归还下拉位移，已经提交的刷新仍可完成。 */
	function cancelPull() {
		// #ifdef WEB
		pull.finish()
		// #endif
		resetPull()
	}

	/** 进度和轻震沿用 RefreshScroll 的阈值与首次移动偏移。 */
	function onPulling(event: UniRefresherEvent) {
		if (!refreshEnabled.value) return
		// #ifdef WEB
		pull.onPulling(event)
		// #endif
		// #ifndef WEB
		request.value?.onPulling(event)
		// #endif
	}

	/** 恢复或中止下拉后允许分页。 */
	function resetPull() {
		request.value?.resetPull()
	}

	/** 同一位置连续定位时，先同步最近一次原生滚动，再提交目标。 */
	function setTop(top: number) {
		interrupt()
		anchor.value = ''
		if (scrollTop.value === top && current !== top) {
			const id = revision
			scrollTop.value = current
			nextTick(() => { if (revision === id) scrollTop.value = top })
		} else scrollTop.value = top
	}

	// 普通分组不订阅视口参数。只在虚拟列表需要下拉或分页时持有请求状态。
	watch(() => active.value ? {
		source: props.sourceKey, top: pixels(props.scrollTop), requests: !!(props.refresh || props.loadMore)
	} : null, (next, old) => {
		if (next?.requests) {
			request.value ??= createRefreshRequest(props, () => REFRESH_THRESHOLD, undefined, onReady)
		} else if (request.value) {
			request.value.disposeRequest()
			request.value = null
		}
		if (!next) {
			if (!old) return
			interrupt()
			cancelPull()
			current = 0
			return
		}
		const reset = !old || next.source !== old.source
		if (reset) {
			request.value?.resetSource()
			// #ifdef WEB
			pull.interrupt()
			// #endif
		} else if (next.top === old.top) return
		setTop(next.top)
		// #ifdef MP-WEIXIN
		if (reset) mp.reset(next.top)
		else mp.scroll(next.top)
		// #endif
	}, { immediate: true })

	/** 记录滚动位置不触发逐帧渲染。 */
	function onScroll(event: UniScrollEvent) {
		current = pixels(event.detail.scrollTop)
		// #ifdef MP-WEIXIN
		mp.scroll(current, event.detail.scrollHeight)
		// #endif
	}

	/** 原生 list-item 在回收池中也保留滚动锚点。 */
	function scrollToIndex(index: number) {
		if (!active.value || !Number.isInteger(index) || index < 0 || index >= rows.value.length) return false
		interrupt()
		// #ifdef APP
		const id = revision
		anchor.value = ''
		nextTick(() => { if (revision === id) anchor.value = prefix + index })
		// #endif
		// #ifdef WEB
		const root = viewport.value as unknown as HTMLElement | null
		if (root) web.jump(root, prefix, index, rows.value.length)
		// #endif
		// #ifdef MP-WEIXIN
		const top = mp.offset(index)
		mp.scroll(top)
		setTop(top)
		// #endif
		return true
	}

	/** 根据当前数组定位，换序后不会沿用旧下标。 */
	function scrollToKey(key: MioListKey) {
		if (!active.value) return false
		const id = listKey(key)
		return scrollToIndex(rows.value.findIndex(row => row.key === id))
	}

	/** 加载失败后等待用户主动重试。 */
	function lower() { request.value?.onReachBottom() }
	/** 页脚主动加载下一页。 */
	function load() { request.value?.loadNext() }
	/** 重试当前页。 */
	function retry() { request.value?.retry() }
	/** 下拉手势达到系统阈值。 */
	function refresh() {
		if (refreshEnabled.value) request.value?.onRefresh()
	}

	onBeforeUnmount(() => {
		interrupt()
		request.value?.disposeRequest()
		// #ifdef MP-WEIXIN
		mp.dispose()
		// #endif
	})
	return {
		prefix, viewport, cells, scrollTop, anchor, threshold, refreshEnabled, triggered, canLoad, status,
		canRefresh, nativeHeader, readHeader, onPulling, resetPull,
		onScroll, begin, cancelPull, interrupt, scrollToIndex, scrollToKey, lower, load, retry, refresh,
		// #ifdef WEB
		contentStyle: pull.contentStyle, headerStyle: pull.headerStyle,
		// #endif
		// #ifdef MP-WEIXIN
		range, probe
		// #endif
	}
}
