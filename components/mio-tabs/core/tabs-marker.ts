import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { MIO_GAP_XS } from '@/utils/mio/tokens'
import type { MioTabsProps, TabsVariant, TabOption } from '../types'
import type { TabCell } from './tabs-layout'

export const DEFAULT_INDICATOR_WIDTH = 20
export const DEFAULT_INDICATOR_HEIGHT = 3
const PILL_INSET_X = 2
const PILL_INSET_Y = 6
const REBOUND_MS = 100
const MOVE_MS = 180

type Marker = TabCell & { stretch: number }
type Read<T> = Readonly<Ref<T>>
interface TabsLayout {
	variant: Read<TabsVariant>
	disabled: Read<boolean>
	cells: Read<Map<string, TabCell>>
	pages: Read<TabOption[]>
	selectedIndex: Read<number>
	position: Read<number>
	followsProgress: Read<boolean>
	instant: Read<boolean>
	width: Read<number>
	total: Read<number>
	actual: Read<number>
}

function dimension(value: number | undefined, fallback: number) {
	return value != null && Number.isFinite(value) ? Math.max(0, value) : fallback
}

// 拉伸只改变宽度，中心始终对准连续页位。
function stretchWidth(distance: number, progress: number, width: number) {
	return Math.min(Math.abs(distance) * .42, width * .54, 27) * Math.sin(Math.PI * progress) ** 2
}

/** 独立点选用同一条 Motion 轨道驱动指示器和标题栏。轮播接管后直接使用它的每个样本。 */
export function createTabsMarker(props: MioTabsProps, layout: TabsLayout) {
	const { pages, position, followsProgress, instant, width, total, actual, cells, variant, disabled } = layout
	const target = ref(0)
	const moving = shallowRef<Marker | null>(null)
	let track: ReturnType<typeof createNumberTrack> | undefined
	let scrollRequest = 0

	// 只插值相邻的有效页。禁用项仍占实际宽度，但不占轮播页号。
	const frame = computed<Marker | null>(() => {
		const p = position.value
		if (p < 0 || p >= pages.value.length || !cells.value.size) return null
		const a = cells.value.get(pages.value[Math.floor(p)].value)
		const b = cells.value.get(pages.value[Math.ceil(p)].value)
		if (!a || !b) return null
		const t = p - Math.floor(p)
		const distance = b.center - a.center
		const base = variant.value === 'pill'
			? Math.max(0, a.width + (b.width - a.width) * t - PILL_INSET_X * 2)
			: dimension(props.indicatorWidth, DEFAULT_INDICATOR_WIDTH)
		const stretch = t && !instant.value && variant.value !== 'text' ? stretchWidth(distance, t, base) : 0
		return { center: a.center + distance * t, width: base, stretch }
	})
	const markerStyle = computed(() => {
		const marker = moving.value ?? frame.value
		if (!marker) return ''
		const w = marker.width + marker.stretch
		const vertical = variant.value === 'pill'
			? 'top:' + PILL_INSET_Y + 'px;bottom:' + PILL_INSET_Y + 'px;'
			: 'bottom:' + MIO_GAP_XS + 'px;height:' + dimension(props.indicatorHeight, DEFAULT_INDICATOR_HEIGHT) + 'px;'
		return 'left:' + (marker.center - w / 2) + 'px;width:' + w + 'px;' + vertical + (disabled.value ? 'opacity:0.35;' : '')
	})

	function clampScroll(x: number) {
		return Math.max(0, Math.min(total.value - width.value, x))
	}
	function centered(cell: TabCell) {
		return clampScroll(cell.center - width.value / 2)
	}

	// 手动横滑只接管滚动。保留用户正在浏览的位置，下一次翻页从这里接续。
	let manual = false
	let anchor: { page: number, left: number, bias: number } | null = null
	function rememberScroll() {
		manual = true
		anchor = null
		if (!moving.value) stop()
	}
	function follow(to: Marker, from: Marker | null, previous: number) {
		if (manual && from) {
			const bias = actual.value - centered(from)
			if (Math.abs(bias) > 1) anchor = { page: previous, left: actual.value, bias }
		}
		manual = false
		if (!anchor) { target.value = centered(to); return }
		const delta = position.value - anchor.page
		const index = layout.selectedIndex.value
		const span = index - anchor.page
		// 跨多页时按整段行程居中，避免第一屏就退回原选中项。
		if (index >= 0 && Math.abs(span) > 1 && delta / span >= 0 && delta / span <= 1) {
			const end = cells.value.get(pages.value[index].value)
			if (end) {
				target.value = anchor.left + (centered(end) - anchor.left) * (delta / span)
				return
			}
		}
		target.value = clampScroll(centered(to) + Math.max(0, 1 - Math.abs(delta)) * anchor.bias)
		if (Math.abs(delta) >= 1) anchor = null
	}

	function stop() {
		scrollRequest++
		if (!track) return
		track.cancel()
		track = undefined
		moving.value = null
	}

	// 手动滚动后，上次传给 scroll-view 的目标可能与新目标相同。先同步读数再重新下发。
	function align() {
		stop()
		const x = frame.value ? centered(frame.value) : 0
		const refresh = manual && target.value === x && Math.abs(actual.value - x) > 1
		manual = false
		anchor = null
		if (!refresh) { target.value = x; return }
		const id = scrollRequest
		target.value = actual.value
		nextTick(() => { if (scrollRequest === id) target.value = x })
	}

	// 快速改选从已提交的画面接续。滚动与位移同时结束，只有独立指示器保留轻微回弹。
	function move(previous: Marker, to: Marker) {
		const from = moving.value ?? previous
		const scrollFrom = track && !manual ? target.value : actual.value
		const scrollTo = centered(to)
		manual = false
		anchor = null
		const distance = to.center - from.center
		const show = variant.value !== 'text' && (distance !== 0 || from.width !== to.width || from.stretch !== 0)
		if (!show && scrollFrom === scrollTo) return align()
		scrollRequest++
		const amplitude = show ? Math.sign(distance) * Math.min(1.5, Math.abs(distance) * .018) : 0
		const duration = MOVE_MS + (Math.abs(amplitude) >= .25 ? REBOUND_MS : 0)
		track ??= createNumberTrack()
		track.play(duration, elapsed => {
			const t = 1 - (1 - Math.min(1, elapsed / MOVE_MS)) ** 2
			if (!manual) target.value = scrollFrom + (scrollTo - scrollFrom) * t
			if (!show) return
			if (elapsed >= MOVE_MS) {
				const u = (elapsed - MOVE_MS) / REBOUND_MS
				moving.value = { ...to, center: to.center + amplitude * 4 * u * (1 - u) ** 2 }
				return
			}
			const w = from.width + (to.width - from.width) * t
			moving.value = { center: from.center + distance * t, width: w,
				stretch: from.stretch * (1 - t) + stretchWidth(distance, t, w) }
		}, () => { moving.value = null; track = undefined })
	}

	// 重复点选可将浏览过的标题栏移回当前项，不发出变更事件。
	function recenter() {
		const to = frame.value
		if (!to) return
		if (instant.value || followsProgress.value) align()
		else move(to, to)
	}

	// 页号相同也可能从点选切到轮播。进入和退出跟手时都不能再播放本地补间。
	watch([frame, position, followsProgress, pages, width, total], (
		[to, p, following, items, viewport, extent], [from, previous, wasFollowing, old, oldViewport, oldExtent]
	) => {
		// 宽度改变时先提交新轨道，否则 scroll-view 会用旧上限截断新目标。
		if (viewport !== oldViewport || extent !== oldExtent) return stop()
		// 新标题尚未量好时保留当前滚动位置，停止用旧坐标插值。
		if (!to) return p < 0 ? align() : stop()
		// 页序改变时旧页号与新页号不再对应，不能从旧页号推导行程。
		if (items !== old && (items.length !== old.length || items.some((item, i) => item.value !== old[i].value))) return align()
		if (p === previous && following === wasFollowing && to.center === from?.center && to.width === from.width) return
		if (following) {
			stop()
			return follow(to, from, previous)
		}
		if (!from || wasFollowing || instant.value || p === previous) return align()
		move(from, to)
	})
	// 旧坐标不再可用，或播放策略切换时，立即提交当前页。恢复后不重播。
	watch([width, total, variant], align, { flush: 'post' })
	watch(instant, () => { if (track) align() })
	onBeforeUnmount(stop)
	return { frame, markerStyle, target, rememberScroll, recenter }
}
