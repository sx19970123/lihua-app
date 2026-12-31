import { computed, ref, watch } from 'vue'
import type { LoadMoreStatus } from '@/components/mio-load-more/types'
import type { MioRefreshResult, MioRefreshScrollProps } from '@/components/mio-refresh-scroll/types'

type RefreshPhase = 'pulling' | 'ready' | 'loading' | 'result'

// 刷新、分页互斥。切换数据源时使上一轮请求和提示计时器失效。
export function createRefreshRequest(props: Pick<MioRefreshScrollProps, 'refresh' | 'refresherEnabled' | 'loadMore' | 'hasMore'>,
	getThreshold?: () => number, scheduleBottom?: () => void, onReady?: () => void) {
	const requestPhase = ref<'loading' | 'result' | null>(null)
	const result = ref<MioRefreshResult>('success')
	const loadState = ref<LoadMoreStatus>('idle')
	const distance = ref(0)
	const refreshing = ref(false)
	const progress = computed(() => Math.min(1, distance.value / (getThreshold?.() ?? 80)))
	// 阈值可以在手指停住时改变。提示与插槽始终读取同一份进度。
	const phase = computed<RefreshPhase>(() => requestPhase.value ?? (progress.value >= 1 ? 'ready' : 'pulling'))
	const canRefresh = computed(() => typeof props.refresh === 'function' && (props.refresherEnabled ?? true))
	const canPull = computed(() => canRefresh.value && loadState.value !== 'loading')
	const canLoad = computed(() => typeof props.loadMore === 'function')
	const footerStatus = computed<LoadMoreStatus>(() => props.hasMore ? loadState.value : 'complete')
	let reachedThreshold = false
	let disposed = false
	let resultTimer: ReturnType<typeof setTimeout> | null = null
	let refreshVersion = 0
	let loadVersion = 0

	// 释放本次下拉对分页的占用。
	function clearDistance() {
		distance.value = 0
		reachedThreshold = false
	}

	// 刷新提示消失后恢复下拉初态。
	function resetPull() {
		if (refreshing.value) return
		requestPhase.value = null
		clearDistance()
	}

	// 撤掉分页器时不打断下拉刷新。
	function resetLoad() {
		loadVersion++
		loadState.value = 'idle'
	}

	// 撤掉刷新能力时保留分页请求及页脚状态。
	function resetRefresh() {
		refreshVersion++
		if (resultTimer != null) clearTimeout(resultTimer)
		resultTimer = null
		refreshing.value = false
		resetPull()
	}

	const stopRefresh = watch(canRefresh, (enabled: boolean) => {
		if (!enabled) resetRefresh()
	}, { flush: 'sync' })
	const stopLoad = watch(canLoad, (enabled: boolean) => {
		if (!enabled) resetLoad()
	}, { flush: 'sync' })

	// 切换列表后立即允许新列表独立刷新和加载。
	function resetSource() {
		resetRefresh()
		resetLoad()
	}

	// 忽略卸载后返回的结果。
	function disposeRequest() {
		disposed = true
		stopRefresh()
		stopLoad()
		resetSource()
	}

	// 每次下拉首次达到刷新阈值时触发反馈。
	function pullTo(dy: number) {
		if (disposed || !canPull.value || refreshing.value) return
		distance.value = Number.isFinite(dy) ? Math.max(0, dy) : 0
		requestPhase.value = null
		if (!reachedThreshold && progress.value >= 1) {
			reachedThreshold = true
			onReady?.()
		}
	}

	function onPulling(event: UniRefresherEvent, offset: number = 0) {
		pullTo(event.detail.dy - offset)
	}

	// 刷新成功时允许重新加载，失败时保留原页脚状态。
	async function onRefresh() {
		const request = props.refresh
		if (disposed || !canPull.value || request == null || refreshing.value) return
		const id = ++refreshVersion
		refreshing.value = true
		requestPhase.value = 'loading'
		let outcome: MioRefreshResult = 'success'
		try {
			await request()
		} catch {
			outcome = 'error'
		}
		if (id !== refreshVersion) return
		if (outcome === 'success') resetLoad()
		result.value = outcome
		requestPhase.value = 'result'
		// 结果收起时即解除分页限制，提示内容保留到 restore。
		resultTimer = setTimeout(() => {
			if (id !== refreshVersion) return
			resultTimer = null
			refreshing.value = false
			clearDistance()
		}, outcome === 'success' ? 300 : 800)
		scheduleBottom?.()
	}

	// 仅本轮分页请求可以更新页脚和触底状态。
	async function loadNext() {
		const request = props.loadMore
		if (disposed || typeof request !== 'function' || !props.hasMore || refreshing.value ||
			loadState.value === 'loading' || distance.value > 0) return
		const id = ++loadVersion
		loadState.value = 'loading'
		let outcome: LoadMoreStatus = 'idle'
		try {
			await request()
		} catch {
			outcome = 'error'
		}
		if (id !== loadVersion) return
		loadState.value = outcome
		scheduleBottom?.()
	}

	// 用户主动重试失败的分页。
	function retry() {
		if (footerStatus.value === 'error') loadNext()
	}

	// 失败后等待用户重试，禁止触底事件持续重发。
	function onReachBottom() {
		if (footerStatus.value === 'idle') loadNext()
	}

	return {
		phase, result, distance, refreshing, progress, canRefresh, canPull, canLoad, footerStatus,
		resetPull, resetSource, disposeRequest, pullTo, onPulling, onRefresh, loadNext, retry, onReachBottom
	}
}
