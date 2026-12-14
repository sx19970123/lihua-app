import { computed, inject, onUnmounted, provide, shallowRef } from 'vue'
import type { ComputedRef, Ref } from 'vue'

const SHEET_SCROLL_KEY = 'mio-sheet-body'

type ScrollSource = {
	atTop: Ref<boolean>
	isTopSettled: () => boolean
	canRefresh: ComputedRef<boolean>
	measure: () => void
	beginResize: () => void
	endResize: () => void
	cancelResize: () => void
}

type BodyProps = {
	bodyAtTop?: boolean | null
	bodyScrollable?: boolean
	closeOnContentDrag?: boolean
}

// #ifdef MP-WEIXIN
export type SheetDragPoint = { id: number, y: number, time: number }
// #endif

type SheetScrollOptions = {
	autoFit?: ComputedRef<boolean>
	lift: ComputedRef<number>
	cancel: () => void
	// #ifdef MP-WEIXIN
	canPull: () => boolean
	lock: number
	drag: (point: SheetDragPoint) => void
	// #endif
}

// 只与最近的抽屉协作。多个列表共用面板时，以本次触摸的列表为准。
export function provideSheetScroll(props: BodyProps, options: SheetScrollOptions) {
	const lists = new Set<ScrollSource>()
	const active = shallowRef<ScrollSource | null>(null)
	// 首指按下时选定本次手势使用的列表边界和刷新配置。
	const activate = (source: ScrollSource) => {
		active.value = source
	}
	// 注册列表。当前列表卸载时取消正文拖动，并切换到仍在面板内的列表。
	const attach = (source: ScrollSource) => {
		lists.add(source)
		if (active.value == null) activate(source)
		return () => {
			lists.delete(source)
			if (active.value !== source) return
			options.cancel()
			active.value = lists.values().next().value ?? null
		}
	}

	// 仅在顶部交接下拉手势，显式传入的 false 优先于列表状态。
	const atTop = computed(() => props.bodyAtTop ?? active.value?.atTop.value ?? false)
	const canClose = computed(() => props.closeOnContentDrag === true && !active.value?.canRefresh.value)
	// 只在按下时判断归位。回弹中起手的整次手势都留给列表。
	const canStartClose = () => {
		if (!atTop.value || !canClose.value) return false
		// #ifdef APP-IOS
		if (props.bodyScrollable && active.value != null) return active.value.isTopSettled()
		// #endif
		return true
	}
	// 抽屉展开完成后重测常驻列表，覆盖关闭期间发生的尺寸变化。
	const measure = () => lists.forEach(source => source.measure())
	const host = {
		attach, activate,
		// 自然高度由面板在正文外补白，不把阻尼行程重复算进滚动内容。
		autoFit: options.autoFit,
		lift: computed(() => props.bodyAtTop == null && !options.autoFit?.value ? options.lift.value : 0),
		// #ifdef MP-WEIXIN
		axis: computed(() => options.canPull() && props.bodyAtTop !== false ? 'down' : ''),
		lock: options.lock,
		drag: options.drag,
		// #endif
	}
	provide(SHEET_SCROLL_KEY, host)
	// #ifdef MP-WEIXIN
	// 内部已有 WXS 时外层不抢同一帧，裸 scroll-view 仍保留外层捕获。
	const outerGuard = computed(() => active.value == null && props.bodyScrollable === true)
	const bodyGuardAxis = computed(() => outerGuard.value && options.canPull() ? 'down' : '')
	// #endif
	return {
		atTop, canClose, canStartClose, measure,
		// 同一面板内的列表一起变高，各自保留原来的阅读位置。
		beginResize: () => lists.forEach(source => source.beginResize()),
		endResize: () => lists.forEach(source => source.endResize()),
		cancelResize: () => lists.forEach(source => source.cancelResize()),
		// #ifdef MP-WEIXIN
		outerGuard, bodyGuardAxis,
		// #endif
		host
	}
}

// 仅向最近的抽屉注册。普通页面返回 null，滚动组件不拦截页面的边界手势。
export function useSheetScrollHost(source: ScrollSource) {
	const host = inject<ReturnType<typeof provideSheetScroll>['host'] | null>(SHEET_SCROLL_KEY, null)
	if (host != null) onUnmounted(host.attach(source))
	return host
}
