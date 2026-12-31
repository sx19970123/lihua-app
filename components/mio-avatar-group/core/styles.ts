import { computed } from 'vue'
import { resolveAvatarRadius } from '@/shared/mio/avatar-size'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { GroupContext } from '../avatar-group-context'
import type { createGroupScroll } from './scroll'

/** 静止布局和 Motion 共用同一套绘制坐标。 */
export function createGroupStyles(ctx: GroupContext, scroll: ReturnType<typeof createGroupScroll>) {
	const { layout, rows, activeId, counterHidden, folding } = ctx
	const inlineStyle = computed(() => ({ marginLeft: -ctx.halfGap.value + 'px', marginRight: -ctx.halfGap.value + 'px' }))
	const buttonExpanded = computed(() => ctx.change.value?.counter?.expanded ?? layout.value.expanded)
	const counter = computed(() => ctx.change.value?.counter ?? { count: layout.value.overflow, total: layout.value.total })
	const counterText = computed(() => counter.value.count > 999 ? '999+' : '+' + counter.value.count)
	const countStyle = computed(() => {
		const size = Math.floor(layout.value.diameter * (counterText.value.length > 3 ? .27 : .34))
		return { fontSize: size + 'px', lineHeight: Math.ceil(size * 1.2) + 'px' }
	})
	const activeIndex = computed(() => activeId.value == null ? 0 : Math.max(0, layout.value.cells.findIndex(cell => cell.id === activeId.value)))
	// 计数或收拢按钮始终占最后一个位置。
	const buttonCell = computed(() => {
		const last = rows.value[rows.value.length - 1]
		return last?.member ? undefined : last
	})
	const buttonDisabled = computed(() => counterHidden.value || buttonCell.value?.leaving === true)
	const memberRows = computed(() => buttonCell.value ? rows.value.slice(0, -1) : rows.value)
	const height = computed(() => ctx.change.value?.height ?? layout.value.height)
	const viewportStyle = computed(() => {
		const initial = !ctx.width.value && layout.value.total ? layout.value.diameter : 0
		return { height: (height.value || initial) + 'px' }
	})
	// 仅向外扩绘制范围，不改变轨道原点、命中坐标和组件占位。固定状态裁到按钮中心。
	const extraY = computed(() => ctx.hasItem.value ? MIO_GAP_SM : 0)
	const extraX = computed(() => {
		if (folding.value) return MIO_GAP_SM
		if (ctx.scrollable.value || layout.value.expanded) return 0
		const pull = ctx.focusAnimated.value ? Math.ceil(layout.value.stretchLimit) : 0
		return Math.max(extraY.value, pull)
	})
	const clipStyle = computed(() => ({
		left: -extraX.value + 'px', top: -extraY.value + 'px',
		width: ((folding.value ? layout.value.width : layout.value.port - scroll.inset.value) + 2 * extraX.value) + 'px',
		height: (height.value + 2 * extraY.value) + 'px'
	}))
	const scrollStyle = computed(() => ({ width: (layout.value.width + 2 * extraX.value) + 'px' }))
	// port 和 track 共用按钮中心作为右边界。实际滚动容器和内容同时加回半个按钮，行程不变。
	const contentWidth = computed(() => {
		const l = layout.value
		return folding.value ? l.width : l.width + (l.track - l.port)
	})
	// iOS 的滚动内容会在轨道底部裁切。把装饰区计入轨道高度，成员在轨道内下移。
	const trackStyle = computed(() => ({
		left: extraX.value + 'px',
		width: contentWidth.value + 'px', height: (height.value + 2 * extraY.value) + 'px'
	}))
	/** 模板只预置透明度。iOS 原生 Motion 会在模板 transform 上叠加位移。 */
	function initialStyle(index: number) {
		const track = ctx.fold.value?.tracks[index] ?? ctx.change.value?.tracks.get(rows.value[index]?.id)
		return track ? { opacity: track.opacity } : {}
	}
	const buttonStyle = computed(() => {
		const size = layout.value.diameter + 'px'
		return { width: size, height: size, left: ((buttonCell.value?.x ?? 0) - (folding.value ? 0 : scroll.inset.value)) + 'px',
			top: (buttonCell.value?.y ?? 0) + 'px', zIndex: rows.value.length + 1,
			...initialStyle(rows.value.length - 1), ...(counterHidden.value && !ctx.focusAnimated.value ? { opacity: 0 } : {}) }
	})
	const arrowStyle = computed(() => ({ opacity: (ctx.fold.value?.arrow ?? 1) >= .5 ? 1 : 0 }))
	const shadowStyle = computed(() => ({
		opacity: scroll.shadow.value,
		borderRadius: resolveAvatarRadius(layout.value.diameter, ctx.defaults.shape.value ?? 'circle', ctx.defaults.radius.value) + 'px'
	}))
	const baseStyles = computed(() => {
		const size = layout.value.diameter + 'px'
		const members = memberRows.value
		// 收展时可能跳过离屏的成员。按实际绘制顺序排层级，让整行都能从收拢按钮下方经过。
		const order = folding.value ? ctx.stackOrder.value : null
		return members.map((cell, i) => ({
			width: size, height: size, left: cell.x + 'px', top: (cell.y + extraY.value) + 'px',
			...initialStyle(i), zIndex: order == null ? cell.layer : order === 'left' ? members.length - i : i + 1
		}))
	})
	const cellStyles = computed(() => {
		const styles = baseStyles.value
		if (activeId.value == null) return styles
		const index = activeIndex.value
		const top = rows.value.length * 2
		if (!ctx.scrollable.value && !layout.value.grid) return styles.map((style, i) => ({ ...style, zIndex: top - Math.abs(i - index) }))
		// 横滚和网格已有独立间距，只提起被操作的头像。
		const next = styles.slice()
		if (next[index]) next[index] = { ...next[index], zIndex: top }
		return next
	})
	return { inlineStyle, buttonExpanded, counter, counterText, countStyle, activeIndex, memberRows, buttonCell, counterHidden: buttonDisabled, viewportStyle, clipStyle, trackStyle,
		scrollStyle, cellStyles, buttonStyle, arrowStyle, shadowStyle }
}
