import { computed, ref } from 'vue'
import type { GroupContext } from '../avatar-group-context'
import type { Layout } from './layout'

/** 兼容原生滚动距离与布局宽度分别取整。 */
const EDGE_TOLERANCE = 1

/** 末位头像与按钮分离时阴影归零。 */
export function overlapShadow(layout: Layout, left: number) {
	const travel = layout.track - layout.port
	if (!layout.expanded || layout.grid || travel <= .5) return 0
	const overlap = travel - left - (layout.pitch - layout.diameter)
	return Math.min(1, Math.max(0, (overlap - .5) / Math.max(1, layout.diameter * .4)))
}

/** 触摸、惯性与回弹交给 scroll-view。只把交接和阴影变化提交给模板。 */
export function createGroupScroll(ctx: GroupContext) {
	const { layout, folding, scrollable: native } = ctx
	const travel = computed(() => Math.max(0, layout.value.track - layout.value.port))
	const hasTail = computed(() => native.value && layout.value.expanded && !layout.value.grid &&
		layout.value.cells.length > layout.value.memberCount)
	const atEnd = ref(false)
	const showTail = computed(() => hasTail.value && atEnd.value && ctx.origins.value == null)
	const shadow = ref(0)
	const target = ref(0)
	let overshoot = 0

	function record(x: number) {
		const max = travel.value
		const left = Math.max(0, Math.min(max, x))
		ctx.scrollLeft = left
		overshoot = x - left
		atEnd.value = max > .5 && left > 0 && max - left <= EDGE_TOLERANCE
		shadow.value = atEnd.value ? 0 : overlapShadow(layout.value, left)
	}

	/** 收拢时沿用起手的投影，随箭头一起淡出。 */
	function sync(previous?: Layout) {
		const closing = folding.value && !layout.value.expanded && previous?.expanded
		const opacity = shadow.value
		record(ctx.scrollLeft)
		if (closing) shadow.value = opacity
		target.value = ctx.scrollLeft
	}

	function onScroll(event: UniScrollEvent) {
		if (ctx.hidden || !native.value) return
		const x = event.detail.scrollLeft
		if (Number.isFinite(x)) record(x)
	}

	// #ifdef WEB
	/** 桌面鼠标没有触摸平移，拖动时只给原生滚动区发目标位置。滚轮和触摸不回写。 */
	function dragMouse(x: number) {
		target.value = Math.max(0, Math.min(travel.value, x))
	}
	// #endif

	return { native, hasTail, showTail, shadow, target, sync, onScroll,
		// #ifdef WEB
		dragMouse,
		// #endif
		get overshoot() { return overshoot } }
}
