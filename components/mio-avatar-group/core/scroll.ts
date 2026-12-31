import { computed, ref } from 'vue'
import type { GroupContext } from '../avatar-group-context'
import { buttonTravel, type Layout } from './layout'

/** 兼容原生滚动距离与布局宽度分别取整。 */
const EDGE_TOLERANCE = 1

/** 末位头像与按钮分离时阴影归零。 */
export function overlapShadow(layout: Layout, left: number) {
	const travel = layout.track - layout.port
	if (!layout.expanded || layout.grid || travel - left <= EDGE_TOLERANCE || travel <= .5) return 0
	const button = layout.cells[layout.memberCount]
	if (!button) return 0
	const overlap = layout.cells[layout.memberCount - 1].x + layout.diameter - left - button.x
	return Math.min(1, Math.max(0, (overlap - .5) / Math.max(1, layout.diameter * .4)))
}

/** 队尾的阴影只影响明暗。按钮仅跟随原生越界行程，松手后回到原位。 */
export function buttonInset(layout: Layout, left: number) {
	const over = left - (layout.track - layout.port)
	if (over <= 0 || layout.track <= layout.port || !layout.expanded || layout.grid || !layout.cells[layout.memberCount]) return 0
	return Math.min(buttonTravel(layout.diameter), over * .25)
}

/** 触摸、惯性与回弹交给 scroll-view。长队中段滑动时不刷新模板。 */
export function createGroupScroll(ctx: GroupContext) {
	const { layout, folding, scrollable: native } = ctx
	const travel = computed(() => Math.max(0, layout.value.track - layout.value.port))
	const shadow = ref(0)
	const displacement = ref(0)
	const inset = computed(() => ctx.essential.value ? 0 : displacement.value)
	const target = ref(0)
	let overshoot = 0

	function record(x: number) {
		const max = travel.value
		const left = Math.max(0, Math.min(max, x))
		ctx.scrollLeft = left
		overshoot = x - left
		shadow.value = overlapShadow(layout.value, left)
		displacement.value = buttonInset(layout.value, x)
	}

	/** 收拢时沿用起手时的投影，随箭头一起切换。 */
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

	return { native, shadow, inset, target, sync, onScroll,
		// #ifdef WEB
		dragMouse,
		// #endif
		get overshoot() { return overshoot } }
}
