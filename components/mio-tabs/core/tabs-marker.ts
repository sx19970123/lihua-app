import { computed, nextTick, onBeforeUnmount, watch, type Ref } from 'vue'
import { pagerSource } from '@/shared/mio/pager-link'
import { MIO_GAP_XS } from '@/utils/mio/tokens'
import type { MioTabsProps, TabsVariant, TabOption } from '../types'
import type { TabCell } from './tabs-layout'
import type { createTabsMotion } from './tabs-motion'
import { markerWidth, PILL_INSET_X, type TabsPagerLayout } from './tabs-pager'

export const DEFAULT_INDICATOR_WIDTH = 20
export const DEFAULT_INDICATOR_HEIGHT = 3
const PILL_INSET_Y = 6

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

/** 布局只提供实测坐标和确认页。外部页位直接定位，独立点选才启动本地动画。 */
export function createTabsMarker(props: MioTabsProps, layout: TabsLayout, motion: ReturnType<typeof createTabsMotion>) {
	const { pages, position, followsProgress, instant, width, total, actual, cells, variant, disabled } = layout
	const lineWidth = computed(() => dimension(props.indicatorWidth, DEFAULT_INDICATOR_WIDTH))
	// 以确认页的宽度排版。连续翻页时只缩放，落稳时胶囊恢复原始圆角比例。
	const basis = computed(() => {
		if (variant.value !== 'pill') return Math.max(1, lineWidth.value)
		const cell = cells.value.get(props.modelValue)
		return Math.max(1, (cell?.width ?? DEFAULT_INDICATOR_WIDTH) - PILL_INSET_X * 2)
	})

	// 只在两端页数吻合、每个有效标题都有坐标后接管。确认页变化只更新胶囊基准宽。
	const valid = computed(() => layout.selectedIndex.value >= 0)
	const pager = computed<TabsPagerLayout | null>(previous => {
		if (followsProgress.value || !valid.value) return null
		const source = pagerSource(props.pager)
		if (!source || pages.value.length !== source.count.value || source.count.value < 2 || !width.value) return null
		const rows: TabCell[] = []
		for (const item of pages.value) {
			const cell = cells.value.get(item.value)
			if (!cell) return null
			rows.push(cell)
		}
		const viewport = width.value
		const limit = Math.max(0, total.value - viewport)
		const line = variant.value === 'pill' ? null : lineWidth.value
		const text = variant.value === 'text'
		if (previous?.source === source && previous.viewport === viewport && previous.limit === limit &&
			previous.line === line && previous.text === text && previous.instant === instant.value &&
			previous.cells.length === rows.length && rows.every((c, i) =>
				c.center === previous.cells[i].center && c.width === previous.cells[i].width)) return previous
		return { source, cells: rows, viewport, limit, line, instant: instant.value, text, basis, actual, selected: layout.selectedIndex }
	})
	motion.observe(pager)

	// 只插值相邻的有效页。禁用项仍占实际宽度，但不占轮播页号。
	const frame = computed<TabCell | null>(() => {
		const p = position.value
		if (p < 0 || p >= pages.value.length || !cells.value.size) return null
		const a = cells.value.get(pages.value[Math.floor(p)].value)
		const b = cells.value.get(pages.value[Math.ceil(p)].value)
		if (!a || !b) return null
		const t = p - Math.floor(p)
		const distance = b.center - a.center
		const line = variant.value === 'pill' ? null : lineWidth.value
		return { center: a.center + distance * t, width: markerWidth(a, b, t, line, instant.value || variant.value === 'text') }
	})
	const visible = computed(() => frame.value != null && variant.value !== 'text')
	// 微信的 v-if 移除节点后，模板引用可能仍指向已经失效的样式对象。
	watch(visible, show => { if (!show) motion.hideMarker() })
	const markerStyle = computed(() => {
		if (!visible.value) return ''
		const pill = variant.value === 'pill'
		// 单独更新布局属性，避免调整厚度时整段覆盖场景写入的 transform。
		return {
			width: basis.value + 'px',
			bottom: (pill ? PILL_INSET_Y : MIO_GAP_XS) + 'px',
			...(pill ? { top: PILL_INSET_Y + 'px' } : { height: dimension(props.indicatorHeight, DEFAULT_INDICATOR_HEIGHT) + 'px' }),
			...(disabled.value ? { opacity: .35 } : {})
		}
	})

	function clampScroll(x: number) {
		return Math.max(0, Math.min(total.value - width.value, x))
	}
	function centered(cell: TabCell) {
		return clampScroll(cell.center - width.value / 2)
	}

	// 手动横滑只接管滚动。保留用户正在浏览的位置，下一次翻页从这里接续。
	let request = 0
	let anchor: { page: number, left: number, bias: number } | null = null
	function rememberScroll() {
		request++
		anchor = null
		motion.hold(actual)
	}
	function follow(to: TabCell, from: TabCell | null, previous: number) {
		if (motion.browsing && from) {
			const bias = actual.value - centered(from)
			if (Math.abs(bias) > 1) anchor = { page: previous, left: actual.value, bias }
		}
		if (!anchor) return centered(to)
		const delta = position.value - anchor.page
		const index = layout.selectedIndex.value
		const span = index - anchor.page
		// 跨多页时按整段行程居中，避免第一屏就退回原选中项。
		if (index >= 0 && Math.abs(span) > 1 && delta / span >= 0 && delta / span <= 1) {
			const end = cells.value.get(pages.value[index].value)
			if (end) return anchor.left + (centered(end) - anchor.left) * (delta / span)
		}
		const x = clampScroll(centered(to) + Math.max(0, 1 - Math.abs(delta)) * anchor.bias)
		if (Math.abs(delta) >= 1) anchor = null
		return x
	}

	// 浏览后原指令有时恰好等于新目标。先以实测位置校准，后来的触摸可撤销回中。
	function align() {
		const id = ++request
		const to = frame.value
		const x = to ? centered(to) : 0
		const refresh = motion.browsing && motion.left.value === x && Math.abs(actual.value - x) > 1
		anchor = null
		motion.place(position.value, to, basis.value, refresh ? actual.value : x)
		if (refresh) nextTick(() => { if (request === id) motion.left.set(x) })
	}

	// 重复点选可将浏览过的标题栏移回当前项，不发出变更事件。
	function recenter() {
		const to = frame.value
		if (!to) return
		if (motion.linked) return motion.linked.recenter(actual.value)
		if (instant.value || followsProgress.value) align()
		else {
			request++
			anchor = null
			motion.scroll(centered(to), actual.value)
		}
	}

	// 宽度变化后要等模板提交新轨道，再按新上限居中。重复量测同一组坐标不打断点选。
	motion.place(position.value, null, basis.value)
	// 离页会在视图更新后释放场景。提前结束点选，确保返回时不会看到中间帧。
	watch(instant, direct => { if (direct) align() })
	watch([frame, position, followsProgress, pages, basis, width, total, variant, instant, pager], (
		[to, p, following, items, base, viewport, extent, style, direct],
		[from, previous, wasFollowing, old, oldBase, oldViewport, oldExtent, oldStyle, wasDirect]
	) => {
		request++
		// 本地保留落稳位置，以便解除连接时立即恢复。联动期间不启动第二条时间轴。
		if (motion.linked && to) {
			anchor = null
			return motion.place(p, to, base, motion.browsing ? undefined : centered(to))
		}
		if (!to && p >= 0) {
			motion.left.stop()
			motion.place(p, null, base)
			return
		}
		if (!to || viewport !== oldViewport || extent !== oldExtent || style !== oldStyle ||
			items.length !== old.length || (items !== old && items.some((item, i) => item.value !== old[i].value))) return align()
		if (p === previous && following === wasFollowing && to.center === from?.center && to.width === from.width &&
			base === oldBase && direct === wasDirect) return
		if (following) return motion.place(p, to, base, follow(to, from, previous))
		if (!from || wasFollowing || direct || p === previous) return align()
		anchor = null
		motion.select(p, to, base, centered(to), actual.value)
	}, { flush: 'post' })
	onBeforeUnmount(() => { request++ })
	return { visible, markerStyle, rememberScroll, recenter }
}
