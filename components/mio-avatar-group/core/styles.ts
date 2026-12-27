import { computed } from 'vue'
import { resolveAvatarRadius } from '@/shared/mio/avatar-size'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { GroupContext } from '../avatar-group-context'
import type { Cell } from './layout'
import type { createGroupScroll } from './scroll'

/** 静止布局、两处收拢入口和 Motion 首帧共用同一套绘制坐标。 */
export function createGroupStyles(ctx: GroupContext, scroll: ReturnType<typeof createGroupScroll>) {
	const { layout, rows, activeId, counterHidden, height, folding } = ctx
	const activeIndex = computed(() => Math.max(0, layout.value.cells.findIndex(cell => cell.id === activeId.value)))
	const memberRows = computed(() => rows.value.filter(cell => cell.member != null))
	const buttonCell = computed(() => rows.value.find(cell => !cell.member))
	const viewportStyle = computed(() => {
		const initial = !ctx.width.value && layout.value.total ? layout.value.diameter : 0
		return { height: (height.value || initial) + 'px' }
	})
	// 仅向外扩绘制范围，不改变轨道原点、命中坐标和组件占位。固定状态裁到按钮中心。
	const extraY = computed(() => ctx.hasItem.value ? MIO_GAP_SM : 0)
	const extraX = computed(() => {
		if (folding.value || ctx.scrollable.value || layout.value.expanded) return 0
		const pull = ctx.focusAnimated.value ? Math.ceil(layout.value.stretchLimit) : 0
		return Math.max(extraY.value, pull)
	})
	const clipStyle = computed(() => ({
		left: -extraX.value + 'px', top: -extraY.value + 'px',
		width: ((folding.value || scroll.showTail.value ? layout.value.width : layout.value.port) + 2 * extraX.value) + 'px',
		height: (height.value + 2 * extraY.value) + 'px'
	}))
	const scrollStyle = computed(() => ({ width: (layout.value.width + 2 * extraX.value) + 'px' }))
	// port 和 track 共用按钮中心作为右边界。实际滚动容器和内容同时加回半个按钮，行程不变。
	const contentWidth = computed(() => {
		const l = layout.value
		return folding.value ? l.width : l.width + (l.track - l.port)
	})
	const tailStyle = computed(() => {
		const d = layout.value.diameter
		return { display: scroll.showTail.value ? 'flex' : 'none',
			width: d + 'px', height: d + 'px', left: (contentWidth.value - d) + 'px',
			top: ((buttonCell.value?.y ?? 0) + extraY.value) + 'px', zIndex: rows.value.length + 1 }
	})
	// iOS 的滚动内容会在轨道底部裁切。把装饰区计入轨道高度，成员在轨道内下移。
	const trackStyle = computed(() => ({
		left: extraX.value + 'px',
		width: contentWidth.value + 'px', height: (height.value + 2 * extraY.value) + 'px'
	}))
	/** 复用节点换位、离场和首次挂载时，模板与 Motion 使用同一个起点。 */
	function initialStyle(cell?: Cell) {
		const from = cell && ctx.origins.value?.get(cell.id)
		if (!cell || !from) return {}
		return { transform: 'translate(' + (from.x - cell.x) + 'px, ' + (from.y - cell.y) + 'px) scale(' + from.scale + ')',
			opacity: from.opacity }
	}
	const buttonStyle = computed(() => {
		const size = layout.value.diameter + 'px'
		return { display: scroll.showTail.value ? 'none' : 'flex',
			width: size, height: size, left: (buttonCell.value?.x ?? 0) + 'px',
			top: (buttonCell.value?.y ?? 0) + 'px', zIndex: rows.value.length + 1,
			...initialStyle(buttonCell.value), ...(counterHidden.value && !ctx.focusAnimated.value ? { opacity: 0 } : {}) }
	})
	const arrowStyle = computed(() => ({ opacity: ctx.arrowOpacity.value }))
	const shadowStyle = computed(() => ({
		opacity: scroll.shadow.value,
		borderRadius: resolveAvatarRadius(layout.value.diameter, ctx.defaults.shape.value ?? 'circle', ctx.defaults.radius.value) + 'px'
	}))
	const baseStyles = computed(() => {
		const size = layout.value.diameter + 'px'
		const members = memberRows.value
		// 收展时可能跳过离屏的成员。按实际绘制顺序排层级，让整行都能从固定按钮下方经过。
		const order = folding.value ? ctx.stackOrder.value : null
		return members.map((cell, i) => ({
			width: size, height: size, left: cell.x + 'px', top: (cell.y + extraY.value) + 'px',
			...initialStyle(cell), zIndex: order == null ? cell.layer : order === 'left' ? members.length - i : i + 1
		}))
	})
	const cellStyles = computed(() => {
		const styles = baseStyles.value
		if (activeId.value == null) return styles
		const index = activeIndex.value
		const top = rows.value.length * 2
		if (!ctx.scrollable.value) return styles.map((style, i) => ({ ...style, zIndex: top - Math.abs(i - index) }))
		// 横滚成员已有独立间距，只提起被操作的头像，保留其他节点的样式引用和层级。
		const next = styles.slice()
		if (next[index]) next[index] = { ...next[index], zIndex: top }
		return next
	})
	return { activeIndex, memberRows, buttonCell, counterHidden, viewportStyle, clipStyle, trackStyle,
		scrollStyle, tailStyle, cellStyles, buttonStyle, arrowStyle, shadowStyle }
}
